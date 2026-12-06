"use server";
import { uuid } from "./contracts";
import { resolveMediaForRoom, type MediaResolution } from "./media-resolve";

export type MediaPreview =
  | { ok: true; media: MediaResolution }
  | { ok: false; code: "auth" | "invalid" | "failed" };

/**
 * The website's "add to room" preview: what this link is and how Katsodi
 * plays it, for an active member of the room. Adding still goes through
 * addToQueue with its unchanged rules.
 */
export async function previewMedia(
  roomId: string,
  url: string,
): Promise<MediaPreview> {
  const room = uuid.safeParse(roomId);
  if (!room.success || typeof url !== "string" || url.length > 4096)
    return { ok: false, code: "invalid" };
  try {
    const media = await resolveMediaForRoom(room.data, url);
    if (media === "auth") return { ok: false, code: "auth" };
    if (media === null) return { ok: false, code: "failed" };
    return { ok: true, media };
  } catch {
    return { ok: false, code: "failed" };
  }
}
