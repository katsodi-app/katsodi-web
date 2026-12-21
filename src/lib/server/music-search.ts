// Server-side only. Track search for music rooms: YouTube Music's catalogue
// of songs and SoundCloud, side by side, so a person can find a track by
// name and add it without looking for its link. SoundCloud is searched
// through its API with keys; without keys its search page's plain-HTML
// version (the one shown without JavaScript) lists each sound's link and
// title, and the queue fills in the cover and length afterwards.
import { mediaDetails } from "./media-details";
import { publicPlayerPage } from "./public-player-request";
import { soundcloudSearchApi } from "./soundcloud-api";
import { musicSearch } from "./youtube-music";

export type TrackHit = {
  source: "youtube" | "soundcloud";
  url: string;
  title: string;
  artist: string;
  cover: string;
  /** Seconds; 0 when unknown. */
  duration: number;
};

const LIMIT = 10;
const cache = new Map<string, { until: number; hits: TrackHit[] }>();

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Number(n)));

/** The sounds on SoundCloud's plain-HTML search page (pure, exported for tests). */
export function soundcloudSearchPage(html: string): TrackHit[] {
  const start = html.indexOf("<noscript>");
  const part = start >= 0 ? html.slice(start, start + 200_000) : "";
  const hits: TrackHit[] = [];
  for (const m of part.matchAll(/<h2><a href="(\/[^"/?#\s]+\/[^"/?#\s]+)">([^<]{1,300})<\/a><\/h2>/g)) {
    const [, path, title] = m;
    const [user, slug] = path.slice(1).split("/");
    // Account pages, not sounds.
    if (["search", "discover", "stream", "you", "charts", "upload", "pages"].includes(user)) continue;
    if (["sets", "tracks", "likes", "reposts", "albums", "followers", "following", "popular-tracks"].includes(slug)) continue;
    hits.push({ source: "soundcloud", url: `https://soundcloud.com${path}`, title: decode(title).trim(), artist: user, cover: "", duration: 0 });
    if (hits.length >= LIMIT) break;
  }
  return hits;
}

async function soundcloud(query: string): Promise<TrackHit[]> {
  const api = await soundcloudSearchApi(query);
  if (api)
    return api
      .filter((t) => typeof t.permalink_url === "string" && /^https:\/\/soundcloud\.com\/[^/?#]+\/[^/?#]+$/.test(t.permalink_url))
      .slice(0, LIMIT)
      .map((t) => ({
        source: "soundcloud" as const,
        url: t.permalink_url!,
        title: String(t.title ?? "").slice(0, 300),
        artist: String(t.user?.username ?? "").slice(0, 120),
        cover: typeof t.artwork_url === "string" && /^https:\/\/i\d?\.sndcdn\.com\//.test(t.artwork_url) ? t.artwork_url.replace(/-large\./, "-t300x300.") : "",
        duration: Number.isFinite(t.duration) && t.duration! > 0 ? Math.round(t.duration! / 1000) : 0,
      }));
  let hits: TrackHit[];
  try {
    const page = await publicPlayerPage(`https://soundcloud.com/search/sounds?q=${encodeURIComponent(query)}`, Date.now() + 6000);
    hits = soundcloudSearchPage(page.body);
  } catch {
    return [];
  }
  // The page names only the link and title: the cover, the performer's
  // name and the length come from each sound's details (cached), for the
  // first few, within a few seconds.
  const limit = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
  return Promise.all(
    hits.map(async (hit, i) => {
      if (i >= 6) return hit;
      const details = await Promise.race([mediaDetails(hit.url).catch(() => null), limit]);
      return details
        ? { ...hit, artist: details.author || hit.artist, cover: details.thumbnail ?? "", duration: details.duration ?? 0 }
        : hit;
    }),
  );
}

async function youtubeMusic(query: string): Promise<TrackHit[]> {
  return (await musicSearch(query, "song")).map((h) => ({
    source: "youtube" as const,
    url: h.url,
    title: h.title,
    artist: h.artists.join(", "),
    // The song's square art at a size that fills a cover (the shelf gives 120 px).
    cover: h.cover.replace(/=w\d+-h\d+(-[a-z0-9-]+)?$/, "=w544-h544$1"),
    duration: h.duration,
  }));
}

/** Tracks for `query` from both sources, interleaved so each shows up early. */
export async function searchTracks(query: string): Promise<TrackHit[]> {
  const key = query.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);
  if (key.length < 2) return [];
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.hits;
  const lists = await Promise.all([youtubeMusic(key).catch(() => []), soundcloud(key).catch(() => [])]);
  const hits: TrackHit[] = [];
  for (let i = 0; lists.some((list) => i < list.length); i++) for (const list of lists) if (i < list.length) hits.push(list[i]);
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + 10 * 60 * 1000, hits });
  return hits;
}
