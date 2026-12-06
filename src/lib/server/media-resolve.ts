import "server-only";
import type { MediaDetails } from "../media";
import {
  detectMedia,
  type ClientSupport,
  type Limitation,
  type MediaDetection,
  type MediaScan,
} from "../media-support";
import { resolvePlayer } from "./player-resolver";
import { scanSource, type SourceScan } from "./media-scan";
import { mediaDetails } from "./media-details";
import { roomSource } from "./room-player";

export type MediaResolution = MediaDetection & {
  /** Title, author and cover from the provider's official oEmbed, or null. */
  details: MediaDetails | null;
  /** What the server read from an unreviewed page or a stream, or null. */
  scan: MediaScan | null;
};

type Lookups = {
  player: typeof resolvePlayer;
  details: typeof mediaDetails;
  scan: typeof scanSource;
};
const live: Lookups = {
  player: resolvePlayer,
  details: mediaDetails,
  scan: scanSource,
};

/**
 * Resolves a pasted link for the "add to room" preview: the shared
 * registry's answer (src/lib/media-support.ts), plus, for known providers
 * only, the official player from their own API (Vimeo/SoundCloud oEmbed,
 * VK's API) and the title from their oEmbed. Unverified sites get no
 * network request here: this is not a public page fetcher, and the room
 * player keeps its own bounded discovery when such a link plays.
 */
export async function resolveMedia(
  input: string,
  lookups: Lookups = live,
  scan = true,
): Promise<MediaResolution> {
  const detection = detectMedia(input);
  if (
    scan &&
    detection.url &&
    (detection.status === "unverified" || detection.provider === "stream")
  ) {
    const found = await lookups.scan(detection.url).catch(() => null);
    return found
      ? fromScan(detection, found)
      : { ...detection, details: null, scan: null };
  }
  const known = detection.status === "ready" || detection.status === "lookup";
  if (!known || !detection.url)
    return { ...detection, details: null, scan: null };
  const url = detection.url;
  const [player, details] = await Promise.all([
    detection.status === "lookup"
      ? lookups.player(url).catch(() => null)
      : Promise.resolve(null),
    lookups.details(url).catch(() => null),
  ]);
  if (detection.status === "ready")
    return { ...detection, details, scan: null };
  if (player?.kind === "iframe")
    return {
      ...detection,
      status: "ready",
      embed: { kind: "iframe", src: player.src },
      limitations: detection.limitations.filter((l) => l !== "lookupNeeded"),
      details,
      scan: null,
    };
  if (player?.kind === "external" && player.reason === "blocked")
    return {
      ...detection,
      status: "blocked",
      support: { web: none, desktop: none, android: none },
      details,
      scan: null,
    };
  return {
    ...detection,
    status: "unavailable",
    support: { web: none, desktop: none, android: none },
    details,
    scan: null,
  };
}
const none: ClientSupport = {
  embed: false,
  playPause: false,
  seek: false,
  sync: false,
};
const noneAnywhere = { web: none, desktop: none, android: none };
const perPerson: ClientSupport = { ...none, embed: true };
const synced: ClientSupport = { embed: true, playPause: true, seek: true, sync: true };
const syncedLive: ClientSupport = { ...synced, seek: false };

/**
 * Turns a scan into the preview's answer. A found player plays everywhere,
 * each person on their own: it is the site's own player in an iframe,
 * which Katsodi cannot drive. A clear HLS stream plays in the apps on the
 * shared timeline (live: pause only); the website does not play streams.
 */
function fromScan(
  detection: MediaDetection,
  { resolution, scan }: SourceScan,
): MediaResolution {
  const base = { ...detection, details: null, scan };
  const stream = scan?.stream;
  if (stream) {
    const mediaType =
      stream.timing === "live" || stream.timing === "event"
        ? ("live" as const)
        : stream.audioOnly
          ? ("track" as const)
          : ("video" as const);
    if (stream.protection !== "none")
      return {
        ...base,
        status: "protected",
        provider: "stream",
        mediaType,
        support: noneAnywhere,
        limitations: [stream.protection === "drm" ? "drm" : "encrypted"],
      };
    if (stream.format === "dash")
      return {
        ...base,
        status: "unsupported",
        provider: "stream",
        mediaType,
        support: noneAnywhere,
        limitations: ["streamNoPlayer"],
      };
    const live = mediaType === "live";
    const app = live ? syncedLive : synced;
    return {
      ...base,
      status: "stream",
      provider: "stream",
      mediaType,
      support: { web: app, desktop: app, android: app },
      limitations: live ? ["livePauseOnly"] : [],
    };
  }
  if (resolution.kind === "iframe")
    return {
      ...base,
      status: "ready",
      providerName: resolution.provider,
      mediaType: scan && scan.audio > 0 && scan.video === 0 ? "track" : "video",
      embed: { kind: "iframe", src: resolution.src },
      support: { web: perPerson, desktop: perPerson, android: perPerson },
      limitations: [
        resolution.presentation === "source-page"
          ? "originalPage"
          : "discoveredPlayer",
      ],
    };
  const refused: Partial<Record<NonNullable<MediaScan["refusal"]>, Limitation>> = {
    challenge: "botProtection",
    denied: "accessDenied",
    frame: "embedBlocked",
  };
  const why = scan?.refusal ? refused[scan.refusal] : undefined;
  if (
    detection.provider === "stream" ||
    (resolution.kind === "external" && resolution.reason === "unavailable")
  )
    return {
      ...base,
      status: why ? "blocked" : "unavailable",
      support: noneAnywhere,
      limitations: why ? [why] : detection.provider === "stream" ? [] : detection.limitations,
    };
  if (resolution.kind === "external" && resolution.reason === "blocked")
    return {
      ...base,
      status: "blocked",
      support: noneAnywhere,
      limitations: [why ?? "embedBlocked"],
    };
  return {
    ...base,
    status: "unsupported",
    support: noneAnywhere,
    limitations: ["noPlayerFound"],
  };
}

/** Scans per room per minute; beyond it the preview answers without one. */
const scanBudget = new Map<string, { since: number; count: number }>();
function mayScan(roomId: string) {
  const now = Date.now();
  const entry = scanBudget.get(roomId);
  if (!entry || now - entry.since > 60000) {
    if (scanBudget.size >= 1024) scanBudget.delete(scanBudget.keys().next().value!);
    scanBudget.set(roomId, { since: now, count: 1 });
    return true;
  }
  return ++entry.count <= 30;
}

/**
 * The same, for an active member of an open room only (the queue's own
 * rule for who may add). "auth" without an account; null when the room is
 * closed, missing or not the caller's.
 */
export async function resolveMediaForRoom(
  roomId: string,
  input: string,
): Promise<MediaResolution | "auth" | null> {
  const source = await roomSource(roomId);
  if (source === "auth" || source === null) return source;
  return resolveMedia(input, live, mayScan(roomId));
}
