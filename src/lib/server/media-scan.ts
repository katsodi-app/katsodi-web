import "server-only";
import type { PlayerResolution } from "../player";
import { detectMedia, type MediaScan } from "../media-support";
import { inspectSource } from "../providers";
import {
  analyzeManifest,
  manifestPath,
  mergeVariant,
  type StreamInfo,
} from "../stream-manifest";
import {
  discoveryReport,
  genericPlayer,
  type DiscoveryReport,
} from "./generic-player-resolver";
import {
  isManifestType,
  publicPlayerPage,
  PublicPageError,
} from "./public-player-request";

export type SourceScan = {
  resolution: PlayerResolution;
  scan: MediaScan | null;
};

const unsupported: PlayerResolution = {
  kind: "external",
  reason: "unsupported",
  sync: false,
};

function refusalOf(error: unknown): MediaScan["refusal"] {
  if (!(error instanceof PublicPageError)) return null;
  if (error.detail === "challenge") return "challenge";
  if (error.detail === "notFound") return "notFound";
  return error.reason === "blocked" ? "denied" : null;
}

function emptyScan(source: MediaScan["source"]): MediaScan {
  return {
    source,
    players: [],
    video: 0,
    audio: 0,
    formats: [],
    captions: false,
    embeds: [],
    ads: false,
    stream: null,
    refusal: null,
  };
}

function publicStream(info: StreamInfo): MediaScan["stream"] {
  // Rendition URLs stay on the server.
  return {
    format: info.format,
    timing: info.timing,
    protection: info.protection,
    drmSystems: info.drmSystems,
    renditions: info.renditions,
    audioOnly: info.audioOnly,
    maxHeight: info.maxHeight,
    codecs: info.codecs,
    features: info.features,
    durationSeconds: info.durationSeconds,
  };
}

/**
 * Reads a manifest the user linked to: the manifest itself and, for an HLS
 * master, the first rendition's media playlist (timing and segment
 * encryption are only written there). Two requests at most; no segment,
 * key or licence is ever requested.
 */
async function scanManifest(url: string, deadline: number): Promise<SourceScan> {
  const scan = emptyScan("stream");
  try {
    const page = await publicPlayerPage(url, deadline, 0, "manifest");
    let info = analyzeManifest(page.body);
    if (!info) return { resolution: { kind: "external", reason: "unavailable", sync: false }, scan };
    if (info.format === "hls" && info.playlist === "master" && info.variants[0]) {
      try {
        const variantUrl = new URL(info.variants[0], page.url).href;
        const variant = await publicPlayerPage(variantUrl, deadline, 0, "manifest");
        const media = analyzeManifest(variant.body);
        if (media?.format === "hls") info = mergeVariant(info, media);
      } catch {
        /* The master's own facts still stand. */
      }
    }
    scan.formats = [info.format];
    scan.stream = publicStream(info);
    // Only a clear HLS stream plays (the link the room holds, nothing
    // derived from it); DASH and protected streams are described only.
    if (
      info.format === "hls" &&
      info.protection === "none" &&
      manifestPath(new URL(url)) === "hls"
    )
      return {
        resolution: {
          kind: "stream",
          src: url,
          provider: new URL(url).hostname,
          live: info.timing === "live" || info.timing === "event",
          sync: false,
        },
        scan,
      };
    return { resolution: unsupported, scan };
  } catch (error) {
    scan.refusal = refusalOf(error);
    return {
      resolution: {
        kind: "external",
        reason:
          error instanceof PublicPageError && error.reason === "blocked"
            ? "blocked"
            : error instanceof PublicPageError && error.detail === "notFound"
              ? "notFound"
              : "unavailable",
        sync: false,
      },
      scan,
    };
  }
}

function pageScan(report: DiscoveryReport): MediaScan {
  const scan = emptyScan("page");
  const players = new Set<string>(),
    formats = new Set<string>(),
    embeds = new Set<string>();
  for (const page of report.pages) {
    page.players.forEach((p) => players.add(p));
    page.formats.forEach((f) => formats.add(f));
    page.embeds.forEach((e) => embeds.add(e));
    scan.video += page.video;
    scan.audio += page.audio;
    scan.captions ||= page.captions;
    scan.ads ||= page.ads;
  }
  scan.players = [...players].slice(0, 8);
  scan.formats = [...formats];
  scan.embeds = [...embeds].slice(0, 6);
  scan.video = Math.min(scan.video, 99);
  scan.audio = Math.min(scan.audio, 99);
  const order = ["challenge", "denied", "frame", "notFound"] as const;
  scan.refusal = order.find((r) => report.refusals.has(r)) ?? null;
  return scan;
}

async function scan(input: string): Promise<SourceScan> {
  const safe = inspectSource(input);
  if (!safe) return { resolution: unsupported, scan: null };
  const deadline = Date.now() + 20000;
  if (manifestPath(new URL(safe.url))) return scanManifest(safe.url, deadline);
  const report = discoveryReport();
  const resolution = await genericPlayer(safe.url, report);
  // A link without a manifest extension that the server answers with an
  // HLS/DASH type is read as a stream instead.
  const top = report.topError;
  if (top?.detail === "type" && top.contentType && isManifestType(top.contentType))
    return scanManifest(safe.url, deadline);
  return { resolution, scan: pageScan(report) };
}

/**
 * The room's own direct HLS link, for the apps' player page: only when the
 * server read its manifest (and first rendition) and found no encryption
 * or DRM. DASH, protected and unread streams give null. The URL is the one
 * the room already holds; nothing is taken from a page.
 */
export async function playableStream(
  url: string,
): Promise<{ src: string; format: "hls"; live: boolean } | null> {
  const detection = detectMedia(url);
  if (detection.provider !== "stream" || !detection.url) return null;
  const found = await scanSource(detection.url).catch(() => null);
  const stream = found?.scan?.stream;
  if (!stream || stream.format !== "hls" || stream.protection !== "none")
    return null;
  return {
    src: detection.url,
    format: "hls",
    live: stream.timing === "live" || stream.timing === "event",
  };
}

const cache = new Map<string, { until: number; result: SourceScan }>();
const pending = new Map<string, Promise<SourceScan>>();

/**
 * Finds the player behind a public link that has no reviewed adapter and
 * describes what was seen. The page is read as HTML (no script runs), at
 * most six requests within 20 s, through publicPlayerPage (public
 * addresses only, pinned DNS, no cookies, size limits). Bot challenges and
 * refusals are reported, never bypassed. Results are cached briefly and
 * at most four scans run at once.
 */
export async function scanSource(input: string): Promise<SourceScan> {
  const key = `scan-v1:${input}`;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.result;
  const underway = pending.get(key);
  if (underway) return underway;
  if (pending.size >= 4)
    return {
      resolution: { kind: "external", reason: "unavailable", sync: false },
      scan: null,
    };
  const lookup = scan(input);
  pending.set(key, lookup);
  try {
    const result = await lookup;
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    const found =
      result.resolution.kind === "iframe" ||
      result.resolution.kind === "stream" ||
      !!result.scan?.stream;
    cache.set(key, { until: Date.now() + (found ? 300000 : 30000), result });
    return result;
  } finally {
    pending.delete(key);
  }
}
