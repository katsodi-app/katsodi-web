import type { RoomSnapshot } from "@/lib/server/network-data";

/**
 * Applies a polled room response to the snapshot already on screen.
 * A full response replaces it. A delta response (with messageIds) carries only
 * new rows plus the ordered id window: rows are reused from the previous
 * snapshot, and ids missing from the window (deleted or scrolled out) drop.
 * Returns null when the delta cannot be applied, so the caller refetches fully.
 */
export function mergeRoomSnapshot(
  previous: RoomSnapshot | null,
  next: RoomSnapshot,
): RoomSnapshot | null {
  if (!next.messageIds) return next;
  if (!previous) return null;
  const known = new Map(
    [...previous.messages, ...next.messages].map((message) => [
      message.id,
      message,
    ]),
  );
  const messages = next.messageIds.map((id) => known.get(id));
  if (messages.some((message) => !message)) return null;
  const merged: RoomSnapshot = {
    ...next,
    messages: messages as RoomSnapshot["messages"],
  };
  delete merged.messageIds;
  return merged;
}

/** True when a scroll container is within `slack` px of its bottom edge. */
export function nearBottom(element: HTMLElement, slack = 80) {
  return (
    element.scrollHeight - element.scrollTop - element.clientHeight <= slack
  );
}

/**
 * How long the room page waits before polling again (Vercel CPU budget):
 * - with Realtime signals every change arrives at once, so polling is only a
 *   safety net for what is not signalled (a presence mark going stale);
 * - without them, every 3 s while something happens or a shared video plays
 *   (a host's pause must arrive quickly), slowing to 6 s and then 10 s while
 *   the room stays quiet. Any change brings it back to 3 s.
 */
export const ROOM_POLL_MS = {
  live: 60_000,
  active: 3_000,
  quiet: 6_000,
  idle: 10_000,
};
export function roomPollDelay(
  live: boolean,
  quietPolls: number,
  playing: boolean,
) {
  if (live) return ROOM_POLL_MS.live;
  if (playing || quietPolls < 5) return ROOM_POLL_MS.active;
  return quietPolls < 15 ? ROOM_POLL_MS.quiet : ROOM_POLL_MS.idle;
}

/**
 * What a poll returned, minus what moves without anything happening: the
 * server extrapolates a playing position, and occupancy pings refresh the
 * room's last_occupied_at. Equal signatures mean a quiet poll.
 */
export function roomSignature(snapshot: RoomSnapshot): string {
  return JSON.stringify({
    ...snapshot,
    room: { ...snapshot.room, last_occupied_at: null, inactive_at: null },
    playback: snapshot.playback && { ...snapshot.playback, position: 0 },
    moments: snapshot.moments && { ...snapshot.moments, now: "" },
  });
}
