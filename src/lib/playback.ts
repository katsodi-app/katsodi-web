import { z } from "zod";
import { manifestPath } from "./stream-manifest";
import {
  frameEmbed,
  inspectSource,
  streamingService,
  tiktokShortLink,
  tiktokVideoId,
  twitchEmbed,
  vkEmbed,
  vkVideoId,
  youtubeVideoId,
} from "./providers";

/** Server-authoritative shared timeline, as returned by get_room_playback. */
export const playbackSchema = z.object({
  state: z.enum(["playing", "paused"]),
  position: z.number().finite().min(0).max(172800),
  updated_at: z.string(),
  source_url: z.string(),
});
export type PlaybackState = z.infer<typeof playbackSchema>;

/** Followers re-seek when they drift further than this from the host. */
export const DRIFT_TOLERANCE = 1.5;

/**
 * Only providers with an official player API can be synchronized. YouTube is
 * the first; everything else keeps independent playback.
 */
export function syncableVideoId(url: string): string | null {
  const source = inspectSource(url);
  return source ? youtubeVideoId(new URL(source.url)) : null;
}

/**
 * The synced-player adapter for a room source, by the exact host of the page
 * the room links to. YouTube, Vimeo, SoundCloud and VK Video expose official
 * player APIs with play/pause/seek; so does a Spotify track (its iFrame API;
 * the app follows it, the website plays it per person). Twitch keeps the
 * timeline through its embed API, and Kick, Google Drive, Rutube and OK
 * through the <video> in their player (desktop app only; the
 * website plays those per person). TikTok's embed player has a postMessage
 * API (play, pause, seekTo, state and time) and syncs everywhere; a short
 * share link plays the player the server finds behind its redirect. Other
 * providers keep independent playback.
 */
export function syncSource(
  url: string,
):
  | "youtube"
  | "vimeo"
  | "soundcloud"
  | "vk"
  | "spotify"
  | "service"
  | "twitch"
  | "frame"
  | "stream"
  | "tiktok"
  | null {
  if (syncableVideoId(url)) return "youtube";
  const source = inspectSource(url);
  if (!source) return null;
  const parsed = new URL(source.url);
  if (vkVideoId(parsed) || vkEmbed(parsed)) return "vk";
  if (tiktokVideoId(parsed) || tiktokShortLink(parsed)) return "tiktok";
  // A subscription service: each person plays it signed in to their own
  // account in the desktop app; the room keeps the timeline.
  if (streamingService(parsed)) return "service";
  if (twitchEmbed(parsed)) return "twitch";
  if (frameEmbed(parsed)) return "frame";
  // A direct HLS link: the stream page (website) or the player page's
  // <video> (apps) plays it once the server has read it as clear.
  if (manifestPath(parsed) === "hls") return "stream";
  const host = parsed.hostname;
  if (
    host === "open.spotify.com" &&
    /^(?:\/intl-[a-z-]+)?\/track\/[A-Za-z0-9]{22}\/?$/.test(parsed.pathname)
  )
    return "spotify";
  if (["vimeo.com", "www.vimeo.com"].includes(host)) return "vimeo";
  // A SoundCloud track known by id (from a set read without API keys).
  if (
    host === "api.soundcloud.com" &&
    /^\/tracks\/\d{1,15}$/.test(parsed.pathname)
  )
    return "soundcloud";
  if (
    ["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(
      host,
    ) &&
    /^\/[^/]+\/[^/]+\/?$/.test(new URL(source.url).pathname)
  )
    return "soundcloud";
  return null;
}

/**
 * Where the shared timeline is now, from a state received `elapsedMs` ago.
 * The server already extrapolated `position` to its response time.
 */
export function expectedPosition(state: PlaybackState, elapsedMs: number) {
  return state.state === "playing"
    ? state.position + Math.max(0, elapsedMs) / 1000
    : state.position;
}

/** True when a local player must seek to rejoin the shared timeline. */
export function drifted(local: number, expected: number) {
  return Math.abs(local - expected) > DRIFT_TOLERANCE;
}
