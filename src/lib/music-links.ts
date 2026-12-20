import { spotifyEmbed } from "./providers";

/** Kinds of music link Katsodi can queue (shared by browser and server). */
export function classifyLink(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  if (host === "youtube.com" || host === "youtu.be") {
    const list = url.searchParams.get("list");
    if (list && /^[A-Za-z0-9_-]{10,64}$/.test(list))
      return { kind: "youtube-playlist" as const, id: list, url };
    return { kind: "single" as const, url };
  }
  if (url.hostname === "open.spotify.com") {
    const embed = spotifyEmbed(url);
    if (!embed) return null;
    const [, type, id] = new URL(embed).pathname.match(
      /^\/embed\/(\w+)\/(\w+)$/,
    )!;
    if (type === "playlist" || type === "album")
      return { kind: `spotify-${type}` as const, id, url };
    return { kind: "single" as const, url };
  }
  if (
    host === "soundcloud.com" &&
    url.pathname.split("/").filter(Boolean).length >= 2
  )
    return /^\/[^/]+\/sets\/[^/]+\/?$/.test(url.pathname)
      ? { kind: "soundcloud-playlist" as const, url }
      : { kind: "single" as const, url };
  return null;
}

/** Whether a link is music or a playlist (the video-room prompt uses this). */
export function isMusicOrPlaylist(input: string) {
  const link = classifyLink(input);
  if (!link) return false;
  return (
    link.kind !== "single" ||
    link.url.hostname === "open.spotify.com" ||
    link.url.hostname.replace(/^(www|m)\./, "") === "soundcloud.com" ||
    link.url.hostname === "music.youtube.com"
  );
}

/**
 * The first link in pasted text, as phones share them ("Listen to … on
 * SoundCloud https://on.soundcloud.com/…"): with or without https://,
 * trailing punctuation dropped. Plain http becomes https. Null without one.
 */
export function extractLink(input: string): string | null {
  const text = input.trim().slice(0, 4096);
  const spotifyUri = text.match(/\bspotify:(track|album|playlist):([A-Za-z0-9]{22})\b/);
  if (spotifyUri) return `https://open.spotify.com/${spotifyUri[1]}/${spotifyUri[2]}`;
  const found =
    text.match(/https?:\/\/[^\s<>"'«»“”]+/i)?.[0] ??
    text.match(
      /\b(?:(?:www|m|music|on)\.)?(?:youtube\.com|youtu\.be|soundcloud\.com|open\.spotify\.com|spotify\.link)\/[^\s<>"'«»“”]*/i,
    )?.[0];
  if (!found) return null;
  const link = found.replace(/[.,;:!?)\]}»”]+$/, "");
  return /^https?:\/\//i.test(link) ? link.replace(/^http:\/\//i, "https://") : `https://${link}`;
}

const TRACKING = /^(si|feature|pp|utm_[a-z]+|ref|nd|context|in|app_platform|ab_channel|p|c)$/i;

/**
 * One spelling per track, album and playlist: YouTube Music, phone and
 * Shorts links become youtube.com watch or playlist links; m.soundcloud.com
 * becomes soundcloud.com; share and tracking parameters are dropped; a
 * YouTube radio mix (list=RD…) is the track alone. Other links stay as given.
 */
export function normalizeMusicLink(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return input.trim();
  }
  if (url.protocol !== "https:") return input.trim();
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  if (host === "youtube.com" || host === "youtu.be") {
    const short = host === "youtu.be" ? url.pathname.slice(1) : url.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/]+)/)?.[1];
    const video = (short || url.searchParams.get("v") || "").trim();
    const list = url.searchParams.get("list") || "";
    const out = new URL("https://www.youtube.com/");
    if (/^[A-Za-z0-9_-]{11}$/.test(video)) {
      out.pathname = "/watch";
      out.searchParams.set("v", video);
      if (list && !/^RD/.test(list)) out.searchParams.set("list", list);
      const start = url.searchParams.get("t");
      if (start && /^\d{1,6}s?$/.test(start)) out.searchParams.set("t", start);
      return out.href;
    }
    if (url.pathname === "/playlist" && list) {
      out.pathname = "/playlist";
      out.searchParams.set("list", list);
      return out.href;
    }
    // YouTube Music's album page (browse/MPREb…) stays: the server finds its playlist.
    if (url.hostname === "music.youtube.com") return url.href;
    out.pathname = url.pathname;
    out.search = url.search;
    return out.href;
  }
  if (host === "soundcloud.com") {
    const out = new URL(`https://soundcloud.com${url.pathname.replace(/\/+$/, "") || "/"}`);
    for (const [key, value] of url.searchParams) if (!TRACKING.test(key)) out.searchParams.set(key, value);
    return out.href;
  }
  if (url.hostname === "open.spotify.com" || url.hostname === "play.spotify.com") {
    const out = new URL(`https://open.spotify.com${url.pathname.replace(/^\/intl-[a-z]{2}(?:-[a-z]{2})?\//i, "/")}`);
    return out.href;
  }
  return url.href;
}

/** Short share links the server opens to learn the real address. */
export function isShortMusicLink(input: string) {
  try {
    const url = new URL(input);
    return (
      url.protocol === "https:" &&
      /^(on\.soundcloud\.com|soundcloud\.app\.goo\.gl|spotify\.link|spotify\.app\.link)$/i.test(url.hostname)
    );
  } catch {
    return false;
  }
}
