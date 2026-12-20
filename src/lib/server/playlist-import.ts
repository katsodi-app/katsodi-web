// Server-side only: imported by server actions (room-actions.ts); it reads
// API keys from the environment, which never reach the browser bundle.
import { classifyLink } from "@/lib/music-links";
import { soundcloudPlaylist } from "./soundcloud-api";
import { spotifyEmbedEntity, type SpotifyEmbedTrack } from "./spotify-embed";
import { soundcloudSetFromPage } from "./soundcloud-page";
import type { PlaylistInfo } from "./contracts";

/**
 * Turns a pasted link into the track links to queue in a music room.
 * Public playlists only, through each service's official API:
 *  - YouTube playlist (`list=`): YouTube Data API v3, key in YOUTUBE_API_KEY;
 *  - Spotify playlist or album: Spotify Web API with the client-credentials
 *    flow (SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET); without those keys,
 *    the track list Spotify's public embed widget shows (spotify-embed.ts);
 *  - public SoundCloud sets use its official client-credentials API; without
 *    those keys, the set's public page (soundcloud-page.ts);
 *  - single YouTube, Spotify and SoundCloud tracks queue without API keys.
 */
export const IMPORT_LIMIT = 300;
export type ImportResult =
  | {
      status: "ok";
      urls: string[];
      source: string;
      capped: boolean;
      playlist?: PlaylistInfo;
    }
  | {
      status: "error";
      code: "unsupported" | "unconfigured" | "notFound" | "empty" | "failed";
      service?: "YouTube" | "Spotify" | "SoundCloud";
    };

const fail = (
  code: Extract<ImportResult, { status: "error" }>["code"],
  service?: "YouTube" | "Spotify" | "SoundCloud",
): ImportResult => ({ status: "error", code, service });

async function json(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  return {
    ok: response.ok,
    status: response.status,
    data: await response.json().catch(() => null),
  };
}

/**
 * A playlist's or album's videos from its public page (ytInitialData), the
 * same way the search reads YouTube without keys: the first ~100 entries.
 * Exported for tests.
 */
export function youtubePlaylistPage(html: string): { ids: string[]; title: string | null; owner: string | null } {
  const start = html.indexOf("var ytInitialData = ");
  const end = start < 0 ? -1 : html.indexOf(";</script>", start);
  if (start < 0 || end < 0) return { ids: [], title: null, owner: null };
  let data: unknown;
  try {
    data = JSON.parse(html.slice(start + "var ytInitialData = ".length, end));
  } catch {
    return { ids: [], title: null, owner: null };
  }
  const ids: string[] = [];
  let title: string | null = null,
    owner: string | null = null;
  const text = (value: unknown) => {
    const node = value as { simpleText?: unknown; runs?: { text?: unknown }[]; content?: unknown } | null;
    const found = node?.simpleText ?? node?.content ?? node?.runs?.map((run) => run.text).join("");
    return typeof found === "string" && found.trim() ? found.trim().replace(/\s+/g, " ").slice(0, 200) : null;
  };
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 40 || ids.length >= IMPORT_LIMIT) return;
    const record = node as Record<string, unknown>;
    // Older pages: playlistVideoRenderer; since 2026: lockupViewModel (contentId).
    const video = (record.playlistVideoRenderer ?? record.playlistPanelVideoRenderer) as { videoId?: unknown } | undefined;
    const lockup = record.lockupViewModel as { contentId?: unknown; contentType?: unknown } | undefined;
    const id = video?.videoId ?? (lockup && String(lockup.contentType ?? "").includes("VIDEO") ? lockup.contentId : undefined);
    if (typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id)) {
      if (!ids.includes(id)) ids.push(id);
      return;
    }
    const meta = record.playlistMetadataRenderer as { title?: unknown } | undefined;
    if (meta && typeof meta.title === "string" && !title) title = meta.title.trim().slice(0, 200) || null;
    const header = (record.playlistHeaderRenderer ?? record.pageHeaderRenderer) as Record<string, unknown> | undefined;
    if (header && !owner) owner = text(header.ownerText) ?? null;
    if (header && !title) title = text(header.pageTitle) ?? text(header.title) ?? null;
    for (const value of Object.values(record)) walk(value, depth + 1);
  };
  walk(data, 0);
  return { ids, title, owner };
}

async function youtubePlaylistWithoutKey(id: string): Promise<ImportResult> {
  const response = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(id)}&hl=en`, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      Accept: "text/html",
      "Accept-Language": "en,ru;q=0.8",
      // Europe: YouTube asks for cookie consent first; this answers "reject all".
      Cookie: "SOCS=CAI",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    },
  });
  if (response.status === 404) return fail("notFound", "YouTube");
  if (!response.ok) return fail("failed", "YouTube");
  const html = await response.text();
  const page = youtubePlaylistPage(html.length > 8 * 1024 * 1024 ? "" : html);
  if (!page.ids.length) return fail(page.title ? "empty" : "notFound", "YouTube");
  return {
    status: "ok",
    urls: page.ids.map((video) => `https://www.youtube.com/watch?v=${video}`),
    source: "YouTube",
    capped: false,
    ...(page.title
      ? { playlist: { title: page.title, cover: `https://i.ytimg.com/vi/${page.ids[0]}/hqdefault.jpg`, owner: page.owner } }
      : {}),
  };
}

async function youtubePlaylist(id: string): Promise<ImportResult> {
  const key = process.env.YOUTUBE_API_KEY;
  // Without the API key, the playlist's public page (albums of YouTube Music too).
  if (!key) return youtubePlaylistWithoutKey(id);
  const urls: string[] = [];
  let page = "";
  do {
    const r = await json(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`,
    );
    if (r.status === 404) return fail("notFound", "YouTube");
    if (!r.ok || !r.data) return fail("failed", "YouTube");
    for (const item of r.data.items ?? []) {
      const video = item?.contentDetails?.videoId;
      if (typeof video === "string" && /^[A-Za-z0-9_-]{11}$/.test(video))
        urls.push(`https://www.youtube.com/watch?v=${video}`);
    }
    page = typeof r.data.nextPageToken === "string" ? r.data.nextPageToken : "";
  } while (page && urls.length < IMPORT_LIMIT);
  return urls.length
    ? {
        status: "ok",
        urls: urls.slice(0, IMPORT_LIMIT),
        source: "YouTube",
        capped: urls.length > IMPORT_LIMIT || !!page,
      }
    : fail("empty", "YouTube");
}

let spotifyToken: { value: string; until: number } | null = null;
async function spotifyAccess() {
  const id = process.env.SPOTIFY_CLIENT_ID,
    secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (spotifyToken && spotifyToken.until > Date.now())
    return spotifyToken.value;
  const r = await json("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!r.ok || typeof r.data?.access_token !== "string") return undefined;
  spotifyToken = {
    value: r.data.access_token,
    until: Date.now() + (Number(r.data.expires_in) || 3600) * 1000 - 60000,
  };
  return spotifyToken.value;
}

async function spotifyList(
  kind: "playlist" | "album",
  id: string,
): Promise<ImportResult> {
  const token = await spotifyAccess();
  if (token === null) return spotifyWidgetList(kind, id);
  // With API keys too, an album's widget page is read once alongside: it
  // fills in every track's title, artists, cover and length for the queue.
  const priming =
    kind === "album" ? spotifyEmbedEntity("album", id).catch(() => null) : null;
  if (!token) return fail("failed", "Spotify");
  const urls: string[] = [];
  let next: string | null =
    kind === "playlist"
      ? `https://api.spotify.com/v1/playlists/${id}/tracks?limit=100&fields=next,items(track(id,type))`
      : `https://api.spotify.com/v1/albums/${id}/tracks?limit=50`;
  while (next && urls.length < IMPORT_LIMIT) {
    const r = await json(next, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (r.status === 404 || r.status === 403)
      return fail("notFound", "Spotify");
    if (!r.ok || !r.data) return fail("failed", "Spotify");
    for (const item of r.data.items ?? []) {
      const track = kind === "playlist" ? item?.track : item;
      if (track?.type === "track" && /^[A-Za-z0-9]{22}$/.test(String(track.id)))
        urls.push(`https://open.spotify.com/track/${track.id}`);
    }
    next =
      typeof r.data.next === "string" &&
      r.data.next.startsWith("https://api.spotify.com/")
        ? r.data.next
        : null;
  }
  await priming;
  return urls.length
    ? {
        status: "ok",
        urls: urls.slice(0, IMPORT_LIMIT),
        source: "Spotify",
        capped: urls.length > IMPORT_LIMIT || !!next,
      }
    : fail("empty", "Spotify");
}

/**
 * Every track of a Spotify playlist or album with its title, artists and
 * length, through the Spotify Web API (keys); null without keys, undefined
 * when Spotify refused. The embed page lists only the first 100.
 */
export async function spotifyApiTracks(
  kind: "playlist" | "album",
  id: string,
): Promise<SpotifyEmbedTrack[] | null | undefined> {
  const token = await spotifyAccess();
  if (token === null) return null;
  if (!token) return undefined;
  const tracks: SpotifyEmbedTrack[] = [];
  let next: string | null =
    kind === "playlist"
      ? `https://api.spotify.com/v1/playlists/${id}/tracks?limit=100&fields=next,items(track(id,type,name,duration_ms,artists(name)))`
      : `https://api.spotify.com/v1/albums/${id}/tracks?limit=50`;
  while (next && tracks.length < IMPORT_LIMIT) {
    const r = await json(next, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok || !r.data) return tracks.length ? tracks : undefined;
    for (const item of r.data.items ?? []) {
      const track = kind === "playlist" ? item?.track : item;
      if (track?.type !== "track" || !/^[A-Za-z0-9]{22}$/.test(String(track.id)) || typeof track.name !== "string") continue;
      tracks.push({
        id: track.id,
        title: track.name.slice(0, 300),
        artists: (Array.isArray(track.artists) ? track.artists : [])
          .map((a: { name?: unknown }) => (typeof a?.name === "string" ? a.name : ""))
          .filter(Boolean)
          .join(", ")
          .slice(0, 300),
        duration: Number.isFinite(track.duration_ms) ? Math.round(track.duration_ms / 1000) : 0,
      });
    }
    next =
      typeof r.data.next === "string" && r.data.next.startsWith("https://api.spotify.com/") ? r.data.next : null;
  }
  return tracks;
}

/** Without API keys: the tracks the public embed widget lists. */
async function spotifyWidgetList(
  kind: "playlist" | "album",
  id: string,
): Promise<ImportResult> {
  const entity = await spotifyEmbedEntity(kind, id);
  if (!entity) return fail("notFound", "Spotify");
  const urls = entity.tracks.map(
    (track) => `https://open.spotify.com/track/${track.id}`,
  );
  return urls.length
    ? {
        status: "ok",
        urls: urls.slice(0, IMPORT_LIMIT),
        source: "Spotify",
        capped: urls.length > IMPORT_LIMIT,
        playlist: {
          title: entity.title,
          cover: entity.cover,
          owner: entity.subtitle,
        },
      }
    : fail("empty", "Spotify");
}

export async function resolveImport(input: string): Promise<ImportResult> {
  const link = classifyLink(input);
  if (!link) return fail("unsupported");
  try {
    if (link.kind === "youtube-playlist") return await youtubePlaylist(link.id);
    if (link.kind === "spotify-playlist")
      return await spotifyList("playlist", link.id);
    if (link.kind === "spotify-album")
      return await spotifyList("album", link.id);
    if (link.kind === "soundcloud-playlist") {
      const playlist = await soundcloudPlaylist(link.url.href);
      if (!playlist) {
        const page = await soundcloudSetFromPage(link.url.href);
        if (!page) return fail("notFound", "SoundCloud");
        return page.urls.length
          ? {
              status: "ok",
              urls: page.urls.slice(0, IMPORT_LIMIT),
              source: "SoundCloud",
              capped: false,
              playlist: {
                title: page.title,
                cover: page.cover,
                owner: page.owner,
              },
            }
          : fail("empty", "SoundCloud");
      }
      const urls = playlist.tracks.map((track) => track.permalink_url!);
      return urls.length
        ? { status: "ok", urls, source: "SoundCloud", capped: playlist.capped }
        : fail("empty", "SoundCloud");
    }
    return {
      status: "ok",
      urls: [link.url.toString()],
      source: link.url.hostname,
      capped: false,
    };
  } catch {
    return fail("failed");
  }
}
