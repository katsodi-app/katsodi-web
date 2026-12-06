/**
 * Reads an HLS playlist or a DASH MPD as text and says what it is: format,
 * master or media playlist, renditions, codecs, live or on demand, and
 * whether it is protected. Nothing here fetches anything; keys, licences
 * and segments are never requested. Encrypted or DRM content is reported
 * as protected so Katsodi never plays it outside its own player.
 */

export type StreamProtection =
  | "none"
  /** HLS AES-128 (the whole segment is encrypted with a key from the site). */
  | "aes-128"
  /** HLS SAMPLE-AES (and SAMPLE-AES-CTR / CENC) without a named DRM. */
  | "sample-aes"
  /** A DRM system (Widevine, PlayReady, FairPlay, ClearKey …). */
  | "drm";

export type StreamInfo = {
  format: "hls" | "dash";
  /** HLS: a master playlist lists renditions; a media playlist lists segments. */
  playlist: "master" | "media" | null;
  /** live: no end (HLS without ENDLIST, DASH type="dynamic"); event: live that keeps its start. */
  timing: "vod" | "live" | "event" | "unknown";
  protection: StreamProtection;
  /** DRM systems named by the manifest (widevine, playready, fairplay, clearkey). */
  drmSystems: string[];
  renditions: number;
  audioOnly: boolean;
  /** Largest picture height announced, or null. */
  maxHeight: number | null;
  codecs: string[];
  /** Media playlists named by a master (relative to its URL), at most 4. */
  variants: string[];
  /** Notes worth knowing: byte ranges, discontinuities, ad markers, several periods. */
  features: ("byteRange" | "discontinuity" | "adMarkers" | "multiPeriod" | "subtitles" | "alternateAudio" | "hdr")[];
  durationSeconds: number | null;
};

/** "hls", "dash" or null, from the first bytes of a document. */
export function sniffManifest(body: string): "hls" | "dash" | null {
  const head = body.replace(/^﻿/, "").trimStart().slice(0, 2048);
  if (head.startsWith("#EXTM3U")) return "hls";
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<MPD[\s>]/.test(head)) return "dash";
  return null;
}

/** Whether a URL's path names a manifest (also Unified Origin's ".mp4/.m3u8"). */
export function manifestPath(url: URL): "hls" | "dash" | null {
  const path = url.pathname.toLowerCase();
  if (/\.m3u8?$/.test(path)) return "hls";
  if (/\.mpd$/.test(path) || /\.ism\/manifest\(format=mpd[^)]*\)$/.test(path)) return "dash";
  if (/\.ism\/manifest\(format=m3u8[^)]*\)$/.test(path)) return "hls";
  return null;
}

const systemIds: Record<string, string> = {
  "edef8ba9-79d6-4ace-a3c8-27dcd51d21ed": "widevine",
  "9a04f079-9840-4286-ab92-e65be0885f95": "playready",
  "94ce86fb-07ff-4f43-adb8-93d2fa968ca2": "fairplay",
  "e2719d58-a985-b3c9-781a-b030af78d30e": "clearkey",
  "1077efec-c0b2-4d02-ace3-3c1e52e2fb4b": "clearkey",
  "3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c": "chinadrm",
};
function hlsKeyFormat(format: string | undefined): string | null {
  if (!format || format === "identity") return null;
  if (/streamingkeydelivery/i.test(format)) return "fairplay";
  const id = format.replace(/^urn:uuid:/i, "").toLowerCase();
  return systemIds[id] ?? (/playready/i.test(format) ? "playready" : "drm");
}

function attributes(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = line.slice(line.indexOf(":") + 1);
  for (const m of body.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g))
    out[m[1]] = m[3] ?? m[2];
  return out;
}

export function analyzeHls(text: string): StreamInfo {
  const lines = text.slice(0, 512 * 1024).split(/\r?\n/).map((l) => l.trim());
  const info: StreamInfo = {
    format: "hls",
    playlist: null,
    timing: "unknown",
    protection: "none",
    drmSystems: [],
    renditions: 0,
    audioOnly: false,
    maxHeight: null,
    codecs: [],
    variants: [],
    features: [],
    durationSeconds: null,
  };
  const codecs = new Set<string>();
  const drm = new Set<string>();
  const features = new Set<StreamInfo["features"][number]>();
  let segments = 0,
    duration = 0,
    endList = false,
    playlistType = "",
    videoVariants = 0,
    nextIsVariant = false;
  const protect = (method: string, format?: string) => {
    if (!method || method === "NONE") return;
    const system = hlsKeyFormat(format);
    if (system) {
      drm.add(system);
      info.protection = "drm";
    } else if (info.protection !== "drm")
      info.protection =
        method === "AES-128" && info.protection !== "sample-aes" ? "aes-128" : "sample-aes";
  };
  for (const line of lines) {
    if (nextIsVariant && line && !line.startsWith("#")) {
      if (info.variants.length < 4) info.variants.push(line);
      nextIsVariant = false;
      continue;
    }
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      info.playlist = "master";
      info.renditions++;
      nextIsVariant = true;
      const a = attributes(line);
      for (const c of (a.CODECS || "").split(",")) if (c.trim()) codecs.add(c.trim());
      const height = Number(a.RESOLUTION?.split("x")[1]);
      if (height) {
        videoVariants++;
        info.maxHeight = Math.max(info.maxHeight ?? 0, height);
      } else if (a.CODECS && /avc1|avc3|hvc1|hev1|dvh1|dvhe|av01|vp09/i.test(a.CODECS)) videoVariants++;
      if (/HDR10|HLG|PQ/i.test(a["VIDEO-RANGE"] || "") || /dvh1|dvhe/i.test(a.CODECS || "")) features.add("hdr");
    } else if (line.startsWith("#EXT-X-MEDIA:")) {
      const a = attributes(line);
      if (a.TYPE === "SUBTITLES" || a.TYPE === "CLOSED-CAPTIONS") features.add("subtitles");
      if (a.TYPE === "AUDIO" && a.URI) features.add("alternateAudio");
    } else if (line.startsWith("#EXT-X-KEY:") || line.startsWith("#EXT-X-SESSION-KEY:")) {
      const a = attributes(line);
      protect(a.METHOD, a.KEYFORMAT);
    } else if (line.startsWith("#EXTINF:")) {
      info.playlist ??= "media";
      segments++;
      duration += Number(line.slice(8).split(",")[0]) || 0;
    } else if (line.startsWith("#EXT-X-ENDLIST")) endList = true;
    else if (line.startsWith("#EXT-X-PLAYLIST-TYPE:")) playlistType = line.slice(21).toUpperCase();
    else if (line.startsWith("#EXT-X-BYTERANGE")) features.add("byteRange");
    else if (line.startsWith("#EXT-X-DISCONTINUITY") && !line.startsWith("#EXT-X-DISCONTINUITY-SEQUENCE"))
      features.add("discontinuity");
    else if (/^#EXT-X-(?:CUE-OUT|CUE-IN|DATERANGE|SCTE35)|^#EXT-OATCLS-SCTE35/.test(line)) features.add("adMarkers");
    else if (line.startsWith("#EXT-X-TARGETDURATION")) info.playlist ??= "media";
  }
  info.codecs = [...codecs].slice(0, 12);
  info.drmSystems = [...drm];
  info.features = [...features];
  if (info.playlist === "media") {
    info.renditions = 1;
    info.timing = endList || playlistType === "VOD" ? "vod" : playlistType === "EVENT" ? "event" : "live";
    info.durationSeconds = endList || playlistType === "VOD" ? Math.round(duration) : null;
    if (!segments) info.timing = "unknown";
  }
  info.audioOnly =
    info.playlist === "master" && info.renditions > 0 && videoVariants === 0 && info.codecs.length > 0;
  return info;
}

function isoDuration(value: string | undefined): number | null {
  const m = value?.match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => Number(x || 0));
  return Math.round(d * 86400 + h * 3600 + min * 60 + s);
}

export function analyzeDash(text: string): StreamInfo {
  const xml = text.slice(0, 512 * 1024).replace(/<!--[\s\S]*?-->/g, "");
  const mpd = xml.match(/<MPD\b[^>]*>/)?.[0] ?? "";
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`))?.[1];
  const drm = new Set<string>();
  let protection: StreamProtection = "none";
  for (const [tag] of xml.matchAll(/<(?:[\w-]+:)?ContentProtection\b[^>]*>/g)) {
    const scheme = (attr(tag, "schemeIdUri") || "").toLowerCase().replace(/^urn:uuid:/, "");
    protection = "drm";
    const system = systemIds[scheme];
    if (system) drm.add(system);
    else if (scheme === "urn:mpeg:dash:mp4protection:2011") drm.add("cenc");
  }
  if (/\bcenc:default_KID\s*=/.test(xml)) protection = "drm";
  const codecs = new Set<string>();
  let video = 0,
    audio = 0,
    maxHeight: number | null = null;
  const features = new Set<StreamInfo["features"][number]>();
  for (const [tag] of xml.matchAll(/<(?:AdaptationSet|Representation)\b[^>]*>/g)) {
    const kind = attr(tag, "contentType") || attr(tag, "mimeType") || "";
    const c = attr(tag, "codecs");
    if (c) for (const part of c.split(",")) codecs.add(part.trim());
    const height = Number(attr(tag, "height"));
    if (height) maxHeight = Math.max(maxHeight ?? 0, height);
    if (/video/.test(kind) || height) video++;
    if (/audio/.test(kind)) audio++;
    if (/text|application\/ttml|wvtt|stpp/.test(kind + (c || ""))) features.add("subtitles");
    if (/dvh1|dvhe|hev1\.2|hvc1\.2/.test(c || "")) features.add("hdr");
  }
  const periods = (xml.match(/<Period\b/g) || []).length;
  if (periods > 1) features.add("multiPeriod");
  if (/<EventStream\b[^>]*scte35|urn:scte:scte35/i.test(xml)) features.add("adMarkers");
  const type = attr(mpd, "type");
  return {
    format: "dash",
    playlist: null,
    timing: type === "dynamic" ? "live" : mpd ? "vod" : "unknown",
    protection,
    drmSystems: [...drm],
    renditions: (xml.match(/<Representation\b/g) || []).length,
    audioOnly: audio > 0 && video === 0,
    maxHeight,
    codecs: [...codecs].slice(0, 12),
    variants: [],
    features: [...features],
    durationSeconds: isoDuration(attr(mpd, "mediaPresentationDuration")),
  };
}

export function analyzeManifest(body: string): StreamInfo | null {
  const kind = sniffManifest(body);
  return kind === "hls" ? analyzeHls(body) : kind === "dash" ? analyzeDash(body) : null;
}

/**
 * Folds a media playlist (the first rendition of a master) into the master's
 * facts: timing and segment-level encryption are only visible there.
 */
export function mergeVariant(master: StreamInfo, variant: StreamInfo): StreamInfo {
  const protection: StreamProtection =
    master.protection === "drm" || variant.protection === "drm"
      ? "drm"
      : master.protection !== "none"
        ? master.protection
        : variant.protection;
  return {
    ...master,
    timing: variant.timing,
    protection,
    drmSystems: [...new Set([...master.drmSystems, ...variant.drmSystems])],
    features: [...new Set([...master.features, ...variant.features])],
    durationSeconds: variant.durationSeconds,
  };
}
