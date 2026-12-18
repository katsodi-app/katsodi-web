import "server-only";
import { z } from "zod";
import { currentAccount } from "@/lib/supabase/server";
import type { NativeErrorCode } from "./native-api";

// Inviting a friend to a room (migration 3600): the invitation is open for
// 3 minutes. Shared by the native routes; "unavailable" until the migration
// is applied.

const invitation = z.object({
  id: z.guid(),
  room_id: z.guid(),
  room_name: z.string(),
  room_format: z.string(),
  from_id: z.guid(),
  from_username: z.string(),
  from_display_name: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
});
export type FriendRoomInvite = z.infer<typeof invitation>;

type Outcome<T> = { ok: true; value: T } | { ok: false; code: NativeErrorCode };

/** The database's answer as a native error: nothing more than it says. */
export function inviteErrorCode(error: { code?: string; message?: string }): NativeErrorCode {
  if (error.code === "PGRST202") return "unavailable";
  if (/slow_down/.test(error.message ?? "")) return "rate_limited";
  if (/invite_unavailable/.test(error.message ?? "")) return "not_found";
  return "access_denied";
}

/** The signed-in caller's client, or why there is none. */
async function account(): Promise<{ client: Client } | { ok: false; code: NativeErrorCode }> {
  const { client, user } = await currentAccount();
  if (!client) return { ok: false, code: "not_configured" };
  if (!user) return { ok: false, code: "auth_required" };
  return { client };
}
type Client = NonNullable<Awaited<ReturnType<typeof currentAccount>>["client"]>;

export async function inviteFriendToRoom(
  roomId: string,
  friendId: string,
): Promise<Outcome<string>> {
  const a = await account();
  if (!("client" in a)) return a;
  const { data, error } = await a.client.rpc("invite_friend_to_room", {
    p_room: roomId,
    p_friend: friendId,
  });
  if (error || typeof data !== "string") return { ok: false, code: error ? inviteErrorCode(error) : "server_error" };
  return { ok: true, value: data };
}

export async function myRoomInvites(): Promise<Outcome<FriendRoomInvite[]>> {
  const a = await account();
  if (!("client" in a)) return a;
  const { data, error } = await a.client.rpc("my_room_invites");
  if (error) return { ok: false, code: inviteErrorCode(error) };
  const parsed = z.array(invitation).safeParse(data);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, code: "unavailable" };
}

export async function answerRoomInvite(
  inviteId: string,
  accept: boolean,
): Promise<Outcome<string | null>> {
  const a = await account();
  if (!("client" in a)) return a;
  const { data, error } = await a.client.rpc("answer_room_invite", {
    p_invite: inviteId,
    p_accept: accept,
  });
  if (error) return { ok: false, code: inviteErrorCode(error) };
  return { ok: true, value: typeof data === "string" ? data : null };
}
