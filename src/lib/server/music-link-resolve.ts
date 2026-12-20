// Server-side only: opens short share links (on.soundcloud.com, spotify.link)
// and YouTube Music album pages to learn the address they stand for. Only
// these fixed hosts are fetched, and only a music service's address is
// accepted at the end; the pasted text itself is never fetched otherwise.
import { extractLink, isShortMusicLink, normalizeMusicLink } from "@/lib/music-links";

const SERVICE = /^(soundcloud\.com|m\.soundcloud\.com|open\.spotify\.com|(www\.|m\.|music\.)?youtube\.com|youtu\.be)$/i;
const SHORT = /^(on\.soundcloud\.com|soundcloud\.app\.goo\.gl|spotify\.link|spotify\.app\.link)$/i;
const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const cache = new Map<string, { until: number; link: string | null }>();

async function page(url: string, redirect: RequestRedirect) {
  return fetch(url, {
    redirect,
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    // Europe: YouTube asks for cookie consent first; SOCS=CAI answers "reject all".
    headers: { "User-Agent": BROWSER, Accept: "text/html", "Accept-Language": "en,ru;q=0.8", Cookie: "SOCS=CAI" },
  });
}

/** The address a short share link redirects to, or null. Exported for tests. */
export async function followShortLink(input: string): Promise<string | null> {
  let current = new URL(input);
  for (let hop = 0; hop < 5; hop++) {
    if (!SHORT.test(current.hostname)) return SERVICE.test(current.hostname) ? current.href : null;
    const response = await page(current.href, "manual");
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, current);
      if (next.protocol !== "https:") return null;
      current = next;
      continue;
    }
    // spotify.link answers some clients with a page that names the address.
    if (response.ok) {
      const html = (await response.text()).slice(0, 512 * 1024);
      const named = html.match(/https:\/\/open\.spotify\.com\/(?:track|album|playlist)\/[A-Za-z0-9]{22}/)?.[0];
      return named ?? null;
    }
    return null;
  }
  return null;
}

/** A YouTube Music album page (browse/MPREb…) as its YouTube playlist, or null. */
export async function youtubeMusicAlbum(input: string): Promise<string | null> {
  const response = await page(input, "error");
  if (!response.ok) return null;
  const html = (await response.text()).slice(0, 6 * 1024 * 1024);
  const list = html.match(/OLAK5uy_[A-Za-z0-9_-]{33}/)?.[0];
  return list ? `https://www.youtube.com/playlist?list=${list}` : null;
}

/**
 * The link in pasted text, in the one spelling Katsodi queues: short links
 * opened, YouTube Music and phone links rewritten (music-links). Null when
 * the text has no link. A short link that cannot be opened stays as it is
 * (the queue then refuses it as an unknown source).
 */
export async function canonicalMusicLink(input: string): Promise<string | null> {
  const found = extractLink(input);
  if (!found) return null;
  const cached = cache.get(found);
  if (cached && cached.until > Date.now()) return cached.link;
  let link = found;
  try {
    if (isShortMusicLink(link)) link = (await followShortLink(link)) ?? link;
    link = normalizeMusicLink(link);
    if (/^https:\/\/music\.youtube\.com\/browse\/MPRE/i.test(link)) link = (await youtubeMusicAlbum(link)) ?? link;
  } catch {
    link = normalizeMusicLink(link);
  }
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  cache.set(found, { until: Date.now() + 10 * 60 * 1000, link });
  return link;
}
