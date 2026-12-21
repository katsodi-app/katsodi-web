// Server-side only. YouTube Music's own search (the one music.youtube.com
// runs), without keys: the Songs shelf lists the album recordings with their
// artists, album and length, which an ordinary YouTube search mixes with
// clips, covers and hour-long loops. Each song is a YouTube video: rooms
// play it with the usual YouTube player.

/** A song or video from the YouTube Music catalogue. */
export type MusicHit = {
  /** https://www.youtube.com/watch?v=… (the link rooms play). */
  url: string;
  title: string;
  /** Artist names, as the catalogue lists them. */
  artists: string[];
  album: string;
  /** Seconds; 0 when unknown. */
  duration: number;
  cover: string;
  /** "song": an album recording; "video": a clip or an upload. */
  kind: "song" | "video";
};

// The search filters the site sends for its Songs and Videos tabs.
const FILTER = { song: "EgWKAQIIAWoKEAkQBRAKEAMQBA==", video: "EgWKAQIQAWoKEAkQChAFEAMQBA==" } as const;
const LIMIT = 10;
const cache = new Map<string, { until: number; hits: MusicHit[] }>();

const seconds = (text: string) => {
  const parts = text.split(":").map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((total, n) => total * 60 + n, 0);
};

type Run = { text?: string; navigationEndpoint?: { browseEndpoint?: { browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } } } };
const pageType = (run: Run) =>
  run.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? "";

/** The songs or videos in a search answer (pure, exported for tests). */
export function musicHits(answer: unknown, kind: MusicHit["kind"]): MusicHit[] {
  const rows: Record<string, unknown>[] = [];
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 40 || rows.length >= LIMIT * 3) return;
    const row = (node as Record<string, unknown>).musicResponsiveListItemRenderer;
    if (row && typeof row === "object") {
      rows.push(row as Record<string, unknown>);
      return;
    }
    for (const value of Object.values(node)) walk(value, depth + 1);
  };
  walk(answer, 0);
  const hits: MusicHit[] = [];
  for (const row of rows) {
    const id = (row.playlistItemData as { videoId?: unknown } | undefined)?.videoId;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
    const columns = Array.isArray(row.flexColumns) ? row.flexColumns : [];
    const runs = (i: number): Run[] =>
      (columns[i] as { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Run[] } } } | undefined)
        ?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
    const title = runs(0).map((r) => r.text ?? "").join("").trim();
    // The second column: "Artist & Artist • Album • 3:22" (songs) or
    // "Artist • 12M views • 3:22" (videos); a "Song" / "Video" label may lead.
    const detail = runs(1);
    const parts: Run[][] = [[]];
    for (const run of detail) {
      if ((run.text ?? "").trim() === "•") parts.push([]);
      else parts[parts.length - 1].push(run);
    }
    const text = (part: Run[] | undefined) => (part ?? []).map((r) => r.text ?? "").join("").trim();
    if (/^(song|video|песня|видео)$/i.test(text(parts[0]))) parts.shift();
    const last = text(parts[parts.length - 1]);
    const duration = /^\d+(:\d{2}){1,2}$/.test(last) ? seconds(last) : 0;
    const artistRuns = parts[0] ?? [];
    const linked = artistRuns.filter((r) => pageType(r) === "MUSIC_PAGE_TYPE_ARTIST").map((r) => (r.text ?? "").trim());
    const artists = (linked.length ? linked : text(artistRuns).split(/\s*(?:,|&| и | x | feat\.? )\s*/i)).filter(Boolean);
    const album =
      kind === "song" ? text(parts.slice(1).find((p) => p.some((r) => pageType(r) === "MUSIC_PAGE_TYPE_ALBUM")) ?? parts[1]) : "";
    const thumbs = (row.thumbnail as { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url?: string }[] } } } | undefined)
      ?.musicThumbnailRenderer?.thumbnail?.thumbnails;
    const cover = thumbs?.[thumbs.length - 1]?.url ?? "";
    if (!title) continue;
    hits.push({
      url: `https://www.youtube.com/watch?v=${id}`,
      title,
      artists,
      album: album === last ? "" : album,
      duration,
      cover: /^https:\/\/[a-z0-9.-]+\.(ggpht|googleusercontent|ytimg)\.com\//.test(cover) ? cover : "",
      kind,
    });
    if (hits.length >= LIMIT) break;
  }
  return hits;
}

/** YouTube Music search for songs (album recordings) or videos; [] when it fails. */
export async function musicSearch(query: string, kind: MusicHit["kind"] = "song"): Promise<MusicHit[]> {
  const key = `${kind}:${query}`;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.hits;
  const response = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://music.youtube.com",
      Cookie: "SOCS=CAI",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20241210.01.00", hl: "en", gl: "US" } },
      query: query.slice(0, 200),
      params: FILTER[kind],
    }),
  }).catch(() => null);
  if (!response?.ok) return [];
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > 4 * 1024 * 1024) return [];
  const hits = musicHits(await response.json().catch(() => null), kind);
  if (cache.size > 500) cache.clear();
  cache.set(key, { until: Date.now() + 30 * 60 * 1000, hits });
  return hits;
}

export type YoutubeInfo = { seconds: number | null; cover: string };
const infos = new Map<string, { until: number; info: YoutubeInfo }>();
const COVER_HOST = /^https:\/\/(?:i\d?\.ytimg\.com|[a-z0-9.-]+\.(?:googleusercontent|ggpht)\.com)\//;

/** The largest picture of a video-details answer, as offered (https on YouTube's hosts only). */
export function largestThumbnail(list: unknown): string {
  if (!Array.isArray(list)) return "";
  let best = "", area = 0;
  for (const item of list as { url?: unknown; width?: unknown; height?: unknown }[]) {
    const url = typeof item?.url === "string" ? item.url : "";
    const size = Number(item?.width) * Number(item?.height);
    if (COVER_HOST.test(url) && url.length <= 2048 && Number.isFinite(size) && size > area) { best = url; area = size; }
  }
  return best;
}

/** A video's length in seconds from the Data API (YOUTUBE_API_KEY), when YouTube Music's answer had none. */
async function dataApiLength(videoId: string): Promise<number | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const url = "https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=" + videoId + "&key=" + encodeURIComponent(key);
  const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!response?.ok) return null;
  const answer = (await response.json().catch(() => null)) as { items?: { contentDetails?: { duration?: unknown } }[] } | null;
  return isoSeconds(answer?.items?.[0]?.contentDetails?.duration);
}

/** An ISO 8601 length ("PT3M21S") in seconds; null otherwise. */
export function isoSeconds(value: unknown): number | null {
  const m = typeof value === "string" ? value.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) : null;
  if (!m) return null;
  const s = Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
  return s > 0 && s <= 172800 ? s : null;
}

/**
 * A YouTube video's length in seconds (its oEmbed has none) and its best
 * picture: a song's square album art, a clip's 16:9 frame without the black
 * bars of hqdefault. From the small video-details answer YouTube Music's
 * player asks for (only the details are read, never a stream); the length
 * falls back to the Data API when a key is set.
 */
export async function youtubeInfo(videoId: string): Promise<YoutubeInfo> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { seconds: null, cover: "" };
  const cached = infos.get(videoId);
  if (cached && cached.until > Date.now()) return cached.info;
  const response = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json", Cookie: "SOCS=CAI" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20241210.01.00", hl: "en", gl: "US" } },
      videoId,
    }),
  }).catch(() => null);
  const answer = response?.ok
    ? ((await response.json().catch(() => null)) as {
        videoDetails?: { lengthSeconds?: unknown; isLive?: unknown; thumbnail?: { thumbnails?: unknown } };
      } | null)
    : null;
  const details = answer?.videoDetails;
  const value = Number(details?.lengthSeconds);
  const live = details?.isLive === true;
  let seconds = !live && Number.isFinite(value) && value > 0 && value <= 172800 ? value : null;
  if (seconds === null && !live) seconds = await dataApiLength(videoId);
  const info = { seconds, cover: largestThumbnail(details?.thumbnail?.thumbnails) };
  if (infos.size > 5000) infos.clear();
  // A failed answer is asked again sooner.
  infos.set(videoId, { until: Date.now() + (details ? 24 * 3600 * 1000 : 10 * 60 * 1000), info });
  return info;
}

/** A YouTube video's length in seconds; null when unknown. */
export async function youtubeLength(videoId: string): Promise<number | null> {
  return (await youtubeInfo(videoId)).seconds;
}
