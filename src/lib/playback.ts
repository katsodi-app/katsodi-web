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

/**
 * The room's sync (the same rules in the desktop and Android apps): every
 * device follows the shared timeline, and a gap of a few seconds is fine.
 * Watching together does not need frame accuracy, and every seek makes a
 * player buffer, so chasing a small gap made players stutter in place.
 * Further than DRIFT_TOLERANCE from it while the room plays, a seek (aimed
 * ahead by the lead the last seek missed by while the player buffered);
 * between NUDGE_TOLERANCE and that, a speed of up to 10 % more or less where
 * the player has one. Watching comes first: a seek shows the player's menu
 * and buffers, a few seconds' lag nobody notices.
 */
export const DRIFT_TOLERANCE = 4;
/** While the room is paused everyone stops on nearly the same frame. */
export const PAUSED_TOLERANCE = 1;
export const NUDGE_TOLERANCE = 1;
/** Back to normal speed within this. */
export const SETTLED_TOLERANCE = 0.3;
/**
 * Catch-up seeks at most this often; each one in a row that did not bring
 * the player within reach doubles the wait, up to MAX_FIX_GAP_MS.
 */
export const FIX_GAP_MS = 30000;
export const MAX_FIX_GAP_MS = 120000;
/** A member's own play or pause is undone at most this often. */
export const REVERT_GAP_MS = 1000;
/** A player seen in the state it was asked for this long after the ask has reached it. */
export const SETTLE_MS = 800;
/** A player still loading after this offers to load again and support. */
export const SLOW_LOAD_MS = 10000;
/** The longest lead a seek aims ahead by. */
export const MAX_LEAD = 2;

/** The wait before the next catch-up seek after `misses` that did not help. */
export function fixGap(misses: number) {
  return Math.min(
    MAX_FIX_GAP_MS,
    FIX_GAP_MS * 2 ** Math.min(2, Math.max(0, misses)),
  );
}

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

/**
 * True when a local player must seek to rejoin the shared timeline (closer
 * while the room is paused).
 */
export function drifted(local: number, expected: number, paused = false) {
  return (
    Math.abs(local - expected) > (paused ? PAUSED_TOLERANCE : DRIFT_TOLERANCE)
  );
}

/**
 * The speed that closes a small gap (drift > 0: behind the room), or
 * `current` when it stays as it is. Rounded to hundredths.
 */
export function catchUpRate(drift: number, current: number) {
  const gap = Math.abs(drift);
  if (gap > DRIFT_TOLERANCE) return 1;
  if (gap > NUDGE_TOLERANCE)
    return (
      Math.round((1 + Math.max(-0.1, Math.min(0.1, drift * 0.05))) * 100) / 100
    );
  return gap < SETTLED_TOLERANCE ? 1 : current;
}

/** The lead after a seek missed by `drift` (> 0: landed behind). */
export function nextLead(lead: number, drift: number) {
  if (Math.abs(drift) >= DRIFT_TOLERANCE) return lead;
  return Math.max(0, Math.min(MAX_LEAD, lead + drift * 0.8));
}

/**
 * A seek the person made: the position jumped ahead of where time takes it,
 * or went back. A stall (buffering) only falls behind and is not a seek, or
 * one device that buffers would pull the whole room back.
 */
export function seekJump(
  last: { position: number; at: number; playing: boolean },
  position: number,
  at: number,
) {
  const predicted =
    last.position + (last.playing ? Math.max(0, at - last.at) / 1000 : 0);
  return position > predicted + 2.5 || position < last.position - 1;
}

/**
 * A host's jump that moves the room: away from where the room is (or no
 * timeline yet). One that lands where the room is (this device's own
 * catch-up seek finishing late) is not, or devices would pull each other
 * back and forth.
 */
export function seekAway(
  position: number,
  state: PlaybackState | null,
  elapsedMs: number,
) {
  if (!state) return true;
  return drifted(
    position,
    expectedPosition(state, elapsedMs),
    state.state === "paused",
  );
}
