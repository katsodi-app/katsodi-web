import type { PlayerResolution } from "../player";
import {
  inspectSource,
  tiktokEmbed,
  tiktokHosts,
  tiktokShortLink,
  tiktokVideoId,
} from "../providers";

const cache = new Map<string, { until: number; video: string | null }>();

/**
 * Where a TikTok redirect points, when it stays on TikTok: a video page,
 * or another short link to follow. Pure, for tests.
 */
export function tiktokRedirect(location: string, from: string): URL | null {
  try {
    const next = new URL(location, from);
    if (
      next.protocol !== "https:" ||
      next.username ||
      next.password ||
      (next.port && next.port !== "443") ||
      !tiktokHosts.includes(next.hostname)
    )
      return null;
    return next;
  } catch {
    return null;
  }
}

/**
 * The video page a TikTok short share link (vm./vt.tiktok.com/<code>)
 * redirects to, as https://www.tiktok.com/@user/video/<id>, or null. Only
 * the redirect itself is read (never the page behind it): a GET without
 * cookies or credentials to TikTok's own short-link hosts, at most three
 * hops, each staying on a TikTok host. Cached 10 minutes (1 for misses).
 */
export async function tiktokVideoPage(input: string): Promise<string | null> {
  const source = inspectSource(input);
  if (!source) return null;
  let url = new URL(source.url);
  if (tiktokVideoId(url)) return canonical(url);
  if (!tiktokShortLink(url)) return null;
  url.hash = "";
  url.search = "";
  const key = url.href;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.video;
  let video: string | null = null;
  try {
    for (let hop = 0; hop < 3 && !video; hop++) {
      const response = await fetch(url.href, {
        redirect: "manual",
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(8000),
        headers: {
          Accept: "text/html",
          // An honest name, as the sites' bot policies ask (never a browser's).
          "User-Agent": "Katsodi-LinkCheck (https://katsodi.watch)",
        },
      });
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (![301, 302, 303, 307, 308].includes(response.status) || !location)
        break;
      const next = tiktokRedirect(location, url.href);
      if (!next) break;
      if (tiktokVideoId(next)) video = canonical(next);
      else if (tiktokShortLink(next)) url = next;
      else break;
    }
  } catch {
    video = null;
  }
  if (cache.size >= 200) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + (video ? 600000 : 60000), video });
  return video;
}

function canonical(url: URL): string | null {
  const id = tiktokVideoId(url);
  if (!id) return null;
  const user = url.pathname.match(/^\/(@[A-Za-z0-9._]{0,40})\/video\//)?.[1];
  // TikTok's oEmbed takes only video page links; for an unknown author
  // "/@/video/<id>" answers too (checked live 2026-12-05).
  return `https://www.tiktok.com/${user ?? "@"}/video/${id}`;
}

/** TikTok's official player for a short share link, or "unavailable". */
export async function tiktokShortPlayer(
  input: string,
): Promise<PlayerResolution> {
  const page = await tiktokVideoPage(input);
  const src = page ? tiktokEmbed(new URL(page)) : null;
  return src
    ? { kind: "iframe", src, provider: "TikTok", sync: false }
    : { kind: "external", reason: "unavailable", sync: false };
}
