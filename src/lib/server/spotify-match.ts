// Server-side only. Spotify as a track list, the music from YouTube: a
// Spotify track, album or playlist is read for each track's title, artists
// and length (the Spotify Web API with keys, every track; without keys the
// embed page, its first 100), and each track is looked up in YouTube
// Music's catalogue of songs. Spotify's own player plays 30 s previews to
// anyone without Premium in it, so the rooms play the YouTube recording.
//
// Matching: the Songs shelf for "artist title" first; when nothing there is
// sure, the Videos shelf and the ordinary YouTube search, then the title
// alone. Each candidate is scored on its title, its artists and its length;
// a different version (live, remix, cover, sped up…) than the track never
// counts. A track without a match stays the Spotify link.
import { classifyLink } from "@/lib/music-links";
import { spotifyEmbedEntity, type SpotifyEmbedTrack } from "./spotify-embed";
import { youtube } from "./video-search";
import { musicSearch, type MusicHit } from "./youtube-music";
import { IMPORT_LIMIT, spotifyApiTracks } from "./playlist-import";
import type { PlaylistInfo } from "./contracts";

export const MATCH_BATCH = 6;

export type SpotifyList = { tracks: SpotifyEmbedTrack[]; playlist: PlaylistInfo | null };

// The app asks for a list a few tracks a call: it is read once a while.
const lists = new Map<string, { until: number; list: SpotifyList }>();

/** The tracks behind a Spotify track, album or playlist link, or null. */
export async function spotifyList(url: string): Promise<SpotifyList | null> {
  const link = classifyLink(url);
  if (!link || link.url.hostname !== "open.spotify.com") return null;
  const cached = lists.get(link.url.href);
  if (cached && cached.until > Date.now()) return cached.list;
  const list = await readList(link);
  if (list) {
    if (lists.size > 200) lists.clear();
    lists.set(link.url.href, { until: Date.now() + 10 * 60 * 1000, list });
  }
  return list;
}

async function readList(link: NonNullable<ReturnType<typeof classifyLink>>): Promise<SpotifyList | null> {
  if (link.kind === "spotify-album" || link.kind === "spotify-playlist") {
    const kind = link.kind === "spotify-album" ? "album" : "playlist";
    const [entity, full] = await Promise.all([
      spotifyEmbedEntity(kind, link.id).catch(() => null),
      spotifyApiTracks(kind, link.id).catch(() => null),
    ]);
    const tracks = full?.length ? full : entity?.tracks;
    if (!tracks?.length) return null;
    return {
      tracks: tracks.slice(0, IMPORT_LIMIT),
      playlist: entity ? { title: entity.title, cover: entity.cover, owner: entity.subtitle } : null,
    };
  }
  const id = link.url.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})/)?.[1];
  if (!id) return null;
  const entity = await spotifyEmbedEntity("track", id);
  if (!entity) return null;
  return { tracks: [{ id, title: entity.title, artists: entity.subtitle ?? "", duration: entity.duration }], playlist: null };
}

/** Letters and digits only, lower case, "ё" as "е", no accents. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/ё/g, "е")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Words that make a different recording of the same song.
const VERSIONS = [
  "live", "remix", "acoustic", "cover", "instrumental", "karaoke", "sped up", "speed up", "slowed",
  "nightcore", "8d", "reverb", "extended", "demo", "piano version", "orchestral", "mashup", "bass boosted",
];
const versions = (text: string) => {
  const words = ` ${plain(text)} `;
  return new Set(VERSIONS.filter((v) => words.includes(` ${v} `)));
};

/** The title without "(feat. …)", "- Remastered 2011", "[Official Video]" and the like. */
const core = (title: string) =>
  plain(
    title
      .replace(/\s*[([][^)\]]*(feat|ft\.|with|remaster|version|edit|official|audio|video|lyric|visuali[sz]er|explicit|clean)[^)\]]*[)\]]/gi, "")
      .replace(/\s+[-–—]\s+(\d{4}\s+)?remaster.*$/i, "")
      .replace(/\s+(feat\.?|ft\.)\s.*$/i, ""),
  ) || plain(title);

/** Shared words over all words (Dice), 0…1. */
const overlap = (a: string, b: string) => {
  const x = a.split(" ").filter(Boolean), y = b.split(" ").filter(Boolean);
  if (!x.length || !y.length) return 0;
  const rest = [...y];
  let same = 0;
  for (const word of x) {
    const i = rest.indexOf(word);
    if (i >= 0) {
      same++;
      rest.splice(i, 1);
    }
  }
  return (2 * same) / (x.length + y.length);
};

export type Candidate = MusicHit & { source: "songs" | "videos" | "youtube" };

/**
 * How sure a candidate is the track, 0…1, or 0 when it is another song,
 * another version or another cut (pure, exported for tests).
 */
export function scoreCandidate(track: SpotifyEmbedTrack, hit: Candidate): number {
  const want = versions(track.title);
  const has = versions(`${hit.title} ${hit.album}`);
  for (const v of has) if (!want.has(v)) return 0;
  for (const v of want) if (!has.has(v)) return 0;
  const gap = track.duration && hit.duration ? Math.abs(track.duration - hit.duration) : null;
  // Longer videos with the song inside, or a different cut, are not the track.
  if (gap !== null && gap > 20) return 0;
  const artists = track.artists.split(",").map(plain).filter(Boolean);
  const theirs = hit.artists.map(plain).filter(Boolean);
  const name = core(track.title);
  let title = core(hit.title);
  // Videos often read "Artist - Title": the artist part is not the title.
  if (hit.source !== "songs") for (const a of [...artists, ...theirs]) title = ` ${title} `.replace(` ${a} `, " ").trim();
  const titleScore = name === title ? 1 : Math.max(overlap(name, title), title.includes(name) && name.length > 3 ? 0.8 : 0);
  if (titleScore < 0.6) return 0;
  const named = (a: string) => theirs.some((t) => t === a || t.includes(a) || a.includes(t)) || plain(hit.title).includes(a);
  // The same title by someone else is a cover (or another song).
  if (artists.length && !artists.some(named)) return 0;
  const artistScore = artists.length === 0 ? 0.5 : 1;
  const lengthScore = gap === null ? 0.4 : gap <= 3 ? 1 : gap <= 8 ? 0.7 : 0.3;
  const shelf = hit.source === "songs" ? 0.05 : /( topic| vevo)$/.test(plain(hit.artists[0] ?? "")) ? 0.03 : 0;
  return Math.min(1, titleScore * 0.45 + artistScore * 0.35 + lengthScore * 0.2 + shelf);
}

/** Enough for a match; [SURE] ends the search early. */
const ENOUGH = 0.7, SURE = 0.9;

/** The best candidate for a track, or null (pure, exported for tests). */
export function pickMatch(track: SpotifyEmbedTrack, hits: Candidate[]): Candidate | null {
  let best: { hit: Candidate; score: number } | null = null;
  for (const hit of hits) {
    const score = scoreCandidate(track, hit);
    if (score >= ENOUGH && (!best || score > best.score)) best = { hit, score };
  }
  return best?.hit ?? null;
}

const fromYoutube = async (query: string): Promise<Candidate[]> =>
  (await youtube(query).catch(() => []))
    .filter((h) => h.source === "youtube" && !h.live)
    .map((h) => ({ url: h.url, title: h.title, artists: [h.author], album: "", duration: h.duration, cover: h.cover, kind: "video", source: "youtube" }));
const fromMusic = async (query: string, kind: MusicHit["kind"]): Promise<Candidate[]> =>
  (await musicSearch(query, kind).catch(() => [])).map((h) => ({ ...h, source: kind === "song" ? "songs" : "videos" }));

/** Looks one track up: the Songs shelf, then videos, then its title alone. */
export async function findTrack(track: SpotifyEmbedTrack): Promise<Candidate | null> {
  const artist = track.artists.split(",")[0]?.trim() ?? "";
  const query = `${artist} ${track.title}`.trim().slice(0, 120);
  const seen: Candidate[] = [];
  const steps: (() => Promise<Candidate[]>)[] = [
    () => fromMusic(query, "song"),
    () => Promise.all([fromMusic(query, "video"), fromYoutube(query)]).then((lists) => lists.flat()),
    () => fromMusic(track.title.slice(0, 120), "song"),
  ];
  let best: Candidate | null = null;
  for (const step of steps) {
    seen.push(...(await step()));
    best = pickMatch(track, seen);
    if (best && scoreCandidate(track, best) >= SURE) break;
  }
  return best;
}

export type MatchedTrack = { spotify: string; url: string; title: string; artists: string; matched: boolean };

/** Finds YouTube versions for a few tracks at once (each search has its own time limit). */
export async function matchTracks(tracks: SpotifyEmbedTrack[]): Promise<MatchedTrack[]> {
  return Promise.all(
    tracks.map(async (track) => {
      const spotify = `https://open.spotify.com/track/${track.id}`;
      const hit = await findTrack(track).catch(() => null);
      return { spotify, url: hit ? hit.url : spotify, title: track.title, artists: track.artists, matched: !!hit };
    }),
  );
}
