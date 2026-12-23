import { z } from "zod";

/**
 * Short-lived things about a room (migration 3700): reactions flying over
 * the video, who has it loaded, and the shared 3-2-1 start.
 */
export const reactionIds = [
  "heart",
  "laugh",
  "wow",
  "cry",
  "angry",
  "clap",
  "fire",
  "like",
  "party",
  "skull",
] as const;
export type ReactionId = (typeof reactionIds)[number];
export const reactionEmoji: Record<ReactionId, string> = {
  heart: "❤️",
  laugh: "😂",
  wow: "😮",
  cry: "😢",
  angry: "😡",
  clap: "👏",
  fire: "🔥",
  like: "👍",
  party: "🎉",
  skull: "💀",
};
export const isReaction = (value: unknown): value is ReactionId =>
  reactionIds.includes(value as ReactionId);

export const roomMomentsSchema = z.object({
  /** The server's time; everything here is counted from it. */
  now: z.string(),
  /** Members whose player has the room's current video loaded. */
  ready: z.array(z.guid()),
  countdown: z
    .object({
      id: z.guid(),
      starts_at: z.string(),
      started_by: z.guid().nullable(),
    })
    .nullable(),
  /** The last few seconds, oldest first. */
  reactions: z.array(
    z.object({
      id: z.guid(),
      user_id: z.guid(),
      reaction: z.enum(reactionIds),
    }),
  ),
});
export type RoomMoments = z.infer<typeof roomMomentsSchema>;

/** Milliseconds to the start, `elapsed` ms after the moments arrived. */
export function countdownLeft(
  moments: Pick<RoomMoments, "now" | "countdown">,
  elapsed: number,
): number | null {
  if (!moments.countdown) return null;
  const left =
    Date.parse(moments.countdown.starts_at) - Date.parse(moments.now) - elapsed;
  return Number.isFinite(left) ? left : null;
}

/** How long "Go!" stays after zero. */
export const COUNTDOWN_GO_MS = 1200;
/** What the screen shows: get ready, 3, 2, 1, go, or nothing any more. */
export function countdownStep(
  left: number | null,
): "ready" | 3 | 2 | 1 | "go" | null {
  if (left === null || left <= -COUNTDOWN_GO_MS) return null;
  if (left <= 0) return "go";
  const second = Math.ceil(left / 1000);
  return second > 3 ? "ready" : (second as 1 | 2 | 3);
}

/** The newer of two readings (a slow answer must not undo a later one). */
export function newerMoments(
  current: RoomMoments | undefined,
  next: RoomMoments | undefined,
): RoomMoments | undefined {
  if (!next) return current;
  if (!current) return next;
  return Date.parse(next.now) >= Date.parse(current.now) ? next : current;
}
