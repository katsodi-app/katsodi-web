"use server";
import { currentActor } from "@/lib/supabase/server";
import { isReaction } from "@/lib/room-moments";
import { uuid, type ActionResult } from "./contracts";

/** Migration 3700; the database checks membership, role, source and pace. */
async function call(
  name: string,
  args: Record<string, string | boolean>,
): Promise<ActionResult> {
  const { client, user } = await currentActor();
  if (!client) return { status: "error", code: "unconfigured" };
  if (!user) return { status: "error", code: "auth" };
  try {
    const { error } = await client.rpc(name, args);
    if (error)
      return {
        status: "error",
        code:
          error.code === "PGRST202"
            ? "mediaUnavailable"
            : error.message.includes("slow_down")
              ? "rateLimit"
              : "failed",
      };
    return { status: "success", code: "saved" };
  } catch {
    return { status: "error", code: "failed" };
  }
}

const source = (form: FormData) => {
  const value = form.get("source");
  return typeof value === "string" && value && value.length <= 2048
    ? value
    : null;
};

/** A reaction everyone in the room sees fly over the video. */
export async function sendReaction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room")),
    reaction = form.get("reaction");
  if (!room.success || !isReaction(reaction))
    return { status: "error", code: "invalid" };
  return call("send_room_reaction", {
    p_room: room.data,
    p_reaction: reaction,
  });
}

/** The caller's player has (ready=1) or no longer has (0) the video loaded. */
export async function setRoomReady(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room")),
    url = source(form),
    ready = form.get("ready");
  if (!room.success || !url || (ready !== "1" && ready !== "0"))
    return { status: "error", code: "invalid" };
  return call("set_room_ready", {
    p_room: room.data,
    p_source: url,
    p_ready: ready === "1",
  });
}

/** Hosts: everyone counts 3-2-1 and the video starts at zero. */
export async function startCountdown(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room")),
    url = source(form);
  if (!room.success || !url) return { status: "error", code: "invalid" };
  return call("start_room_countdown", { p_room: room.data, p_source: url });
}

export async function cancelCountdown(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room"));
  if (!room.success) return { status: "error", code: "invalid" };
  return call("cancel_room_countdown", { p_room: room.data });
}

/** At zero a client asks the room to play; only the first one does it. */
export async function finishCountdown(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room")),
    countdown = uuid.safeParse(form.get("countdown"));
  if (!room.success || !countdown.success)
    return { status: "error", code: "invalid" };
  return call("finish_room_countdown", {
    p_room: room.data,
    p_countdown: countdown.data,
  });
}
