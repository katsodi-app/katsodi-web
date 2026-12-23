"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAccount, currentActor } from "@/lib/supabase/server";
import { privacyVersion, termsVersion } from "@/content/legal/versions";
import { GUEST_NAME } from "@/lib/guests";
import { inviteTokenSchema, uuid, type ActionResult } from "./contracts";
import { guestAttemptAllowed } from "./guest-entry";

const failure = (code: ActionResult["code"]): ActionResult => ({
  status: "error",
  code,
});
const entryFailure = (message: string) =>
  message.includes("guests_closed") || message === "closed"
    ? failure("guestsClosed")
    : message.includes("guests_full") || message === "full"
      ? failure("guestsFull")
      : message.includes("account_suspended")
        ? failure("suspended")
        : failure("failed");

/**
 * Enters a room without an account (migration 3900): by an invitation
 * ("token") or a public room's link ("room"). Makes an anonymous Supabase
 * user with a nickname; the room is asked first, so a dead link makes none.
 */
export async function enterAsGuest(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const token = inviteTokenSchema.safeParse(form.get("token")),
    room = uuid.safeParse(form.get("room")),
    name = String(form.get("name") ?? "").trim();
  if ((!token.success && !room.success) || !GUEST_NAME.test(name))
    return failure("invalid");
  if (form.get("terms") !== "accepted") return failure("terms");
  const { client, user } = await currentActor();
  if (!client) return failure("unconfigured");
  let entered: string | null = null;
  try {
    if (!user) {
      const entry = await client.rpc("guest_entry", {
        p_token: token.success ? token.data : null,
        p_room: token.success ? null : room.data,
      });
      if (entry.error)
        return failure(
          entry.error.code === "PGRST202" ? "guestsUnavailable" : "failed",
        );
      if (entry.data !== "ok") return entryFailure(String(entry.data));
      const from = (await headers()).get("x-forwarded-for")?.split(",")[0];
      if (!guestAttemptAllowed(from?.trim() || "unknown"))
        return failure("rateLimit");
      const signed = await client.auth.signInAnonymously({
        options: {
          data: {
            terms_version: termsVersion,
            privacy_version: privacyVersion,
            terms_accepted_at: new Date().toISOString(),
          },
        },
      });
      if (signed.error)
        return failure(
          signed.error.status === 429
            ? "rateLimit"
            : signed.error.code === "anonymous_provider_disabled"
              ? "guestsUnavailable"
              : "failed",
        );
    }
    // An account that opened this form keeps its own name.
    const named =
      user && !user.is_anonymous
        ? { error: null }
        : await client.rpc("set_guest_name", { p_name: name });
    const joined = named.error
      ? named
      : token.success
        ? await client.rpc("redeem_room_invite", { p_token: token.data })
        : await client.rpc("join_room", { p_room: room.data });
    if (joined.error) {
      // Do not leave a guest who got nowhere signed in.
      if (!user) await client.auth.signOut();
      return entryFailure(joined.error.message);
    }
    entered = token.success
      ? String("data" in joined ? joined.data : "")
      : (room.data ?? null);
  } catch {
    return failure("failed");
  }
  if (!uuid.safeParse(entered).success) return failure("failed");
  revalidatePath(`/room/${entered}`);
  redirect(`/room/${entered}`);
}

/** Owner or moderator: guests may enter this room, or not. */
export async function setRoomGuests(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const room = uuid.safeParse(form.get("room")),
    open = form.get("open");
  if (!room.success || (open !== "true" && open !== "false"))
    return failure("invalid");
  const { client, user } = await currentAccount();
  if (!client) return failure("unconfigured");
  if (!user) return failure("auth");
  try {
    const { error } = await client.rpc("set_room_guests", {
      p_room: room.data,
      p_allowed: open === "true",
    });
    if (error)
      return failure(
        error.code === "PGRST202" ? "guestsUnavailable" : "failed",
      );
  } catch {
    return failure("failed");
  }
  revalidatePath(`/room/${room.data}`);
  return { status: "success", code: "saved" };
}
