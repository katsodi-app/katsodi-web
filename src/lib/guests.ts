/** A guest's nickname (migration 3900): 2-24 characters, never like a @username. */
export const GUEST_NAME = /^[^@<>/\\\u0000-\u001f\u007f]{2,24}$/;

/** Whether the room admits guests; private rooms do until a host decides. */
export function admitsGuests(room: {
  visibility: "public" | "private";
  guests_allowed?: boolean | null;
}): boolean {
  if (room.guests_allowed === undefined) return false;
  return room.guests_allowed ?? room.visibility === "private";
}
