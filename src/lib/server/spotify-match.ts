// Server-side only. "A similar track on YouTube" for Spotify links, for
// people who chose not to play from Spotify (Spotify plays 30 s previews
// without its sign-in). The Spotify embed page names each track's title,
// artists and length; the YouTube results page (video-search, no keys) is
// searched for "artist title", and a result counts only when its length is
// close and its title names the track. A track without a match stays the
// Spotify link.
import { classifyLink } from "@/lib/music-links";
import { spotifyEmbedEntity, type SpotifyEmbedTrack } from "./spotify-embed";
import { youtube, type VideoHit } from "./video-search";
import { IMPORT_LIMIT } from "./playlist-import";
import type { PlaylistInfo } from "./contracts";

export const MATCH_BATCH = 6;

export type SpotifyList = { tracks: SpotifyEmbedTrack[]; playlist: PlaylistInfo | null };

/** The tracks behind a Spotify track, album or playlist link (widget data), or null. */
export async function spotifyList(url: string): Promise<SpotifyList | null> {
  const link = classifyLink(url);
  if (!link || link.url.hostname !== "open.spotify.com") return null;
  if (link.kind === "spotify-album" || link.kind === "spotify-playlist") {
    const entity = await spotifyEmbedEntity(link.kind === "spotify-album" ? "album" : "playlist", link.id);
    if (!entity) return null;
    return {
      tracks: entity.tracks.slice(0, IMPORT_LIMIT),
      playlist: { title: entity.title, cover: entity.cover, owner: entity.subtitle },
    };
  }
  const id = link.url.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})/)?.[1];
  if (!id) return null;
  const entity = await spotifyEmbedEntity("track", id);
  if (!entity) return null;
  return { tracks: [{ id, title: entity.title, artists: entity.subtitle ?? "", duration: entity.duration }], playlist: null };
}

/** Letters and digits only, lower case, "ё" as "е" (for comparing titles). */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/ё/g, "е")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/** The title without "(feat. …)", "- Remastered 2011" and the like. */
const core = (title: string) =>
  plain(title.replace(/\s*[([].*?(feat|ft\.|with|remaster|version|edit|mix)[^)\]]*[)\]]/gi, "").replace(/\s+-\s+.*$/, "")) ||
  plain(title);

/** The best YouTube result for a track, or null (pure, exported for tests). */
export function pickMatch(track: SpotifyEmbedTrack, hits: VideoHit[]): VideoHit | null {
  const name = core(track.title);
  const artist = plain(track.artists.split(",")[0] ?? "");
  let best: { hit: VideoHit; score: number } | null = null;
  for (const hit of hits) {
    if (hit.live || hit.source !== "youtube") continue;
    const title = plain(hit.title);
    if (!name || !title.includes(name)) continue;
    const gap = track.duration && hit.duration ? Math.abs(track.duration - hit.duration) : null;
    // Long videos with the song inside (or a different cut) are not the track.
    if (gap !== null && gap > 15) continue;
    let score = gap === null ? 2 : 10 - Math.min(10, gap);
    const channel = plain(hit.author);
    if (artist && (title.includes(artist) || channel.includes(artist))) score += 6;
    if (/ topic$/.test(channel) || /official audio|audio/.test(title)) score += 3;
    if (/\b(live|cover|karaoke|instrumental|nightcore|sped up|slowed|8d)\b/.test(title) && !/\b(live|cover|slowed|sped up)\b/.test(plain(track.title)))
      score -= 8;
    if (!best || score > best.score) best = { hit, score };
  }
  return best && best.score >= 6 ? best.hit : null;
}

export type MatchedTrack = { spotify: string; url: string; title: string; artists: string; matched: boolean };

/** Finds YouTube versions for a few tracks at once (each search has its own time limit). */
export async function matchTracks(tracks: SpotifyEmbedTrack[]): Promise<MatchedTrack[]> {
  return Promise.all(
    tracks.map(async (track) => {
      const spotify = `https://open.spotify.com/track/${track.id}`;
      const query = `${track.artists.split(",")[0] ?? ""} ${track.title}`.trim().slice(0, 120);
      const hit = await youtube(query).then((hits) => pickMatch(track, hits)).catch(() => null);
      return { spotify, url: hit ? hit.url : spotify, title: track.title, artists: track.artists, matched: !!hit };
    }),
  );
}
