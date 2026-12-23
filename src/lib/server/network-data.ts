import "server-only";
import { z } from "zod";
import { currentViewer } from "@/lib/supabase/server";
import { deleteBrowserSession, hyperbeamKey, safeEmbedUrl } from "./hyperbeam";
import { voiceConfig } from "./voice";
import { demoCurrent, demoRecord, type RoomDemo } from "@/lib/demo";
export type { RoomDemo } from "@/lib/demo";
import { readMoments } from "./room-moments";
import type { RoomMoments } from "@/lib/room-moments";
import { playbackSchema, syncSource, type PlaybackState } from "@/lib/playback";
export const networkRoomRecord = z.object({
  id: z.guid(),
  owner_id: z.guid(),
  name: z.string(),
  description: z.string(),
  format: z.enum(["video", "music"]),
  visibility: z.enum(["public", "private"]),
  url: z.string(),
  art: z.enum(["orbit", "wave", "moon", "sun"]),
  closed_at: z.string().nullable(),
  created_at: z.string(),
  fandom_id: z.string().nullable().optional(),
  source_updated_at: z.string().nullable().optional(),
  // Room lifecycle (migration 2000); absent before it is applied.
  last_occupied_at: z.string().nullable().optional(),
  inactive_at: z.string().nullable().optional(),
  // Music rooms: one shared player, or each member's own (migration 3400).
  music_mode: z.enum(["synced", "own"]).optional(),
  // Music rooms: members add and play tracks unless hosts close it (migration 3500).
  members_queue: z.boolean().optional(),
  // People without an account (migration 3900); null: private rooms admit them.
  guests_allowed: z.boolean().nullable().optional(),
});
const memberRecord = z.object({
  user_id: z.string(),
  role: z.enum(["owner", "moderator", "member"]),
  status: z.string(),
});
/** A membership row; `present_at` exists from migration 3100. */
const membershipRow = memberRecord.extend({
  present_at: z.string().nullable().optional(),
});
/** Pings come every ~30 s; after this long without one a person is gone. */
export const PRESENCE_WINDOW_MS = 2 * 60 * 1000;
/**
 * Who is in the room now (migration 3100: one room per person): the viewer,
 * and members whose presence mark is fresh. Without the column everyone
 * counts, as before.
 */
export function presentMembers<
  T extends { user_id: string; present_at?: string | null },
>(rows: T[], viewer: string, now = Date.now()): T[] {
  return rows.filter(
    (m) =>
      m.user_id === viewer ||
      m.present_at === undefined ||
      (m.present_at !== null &&
        now - Date.parse(m.present_at) < PRESENCE_WINDOW_MS),
  );
}
const messageRecord = z.object({
  id: z.string(),
  sender_id: z.string(),
  body: z.string(),
  created_at: z.string(),
  kind: z.enum(["text", "sticker", "image"]).default("text"),
  sticker_id: z.string().nullable().optional(),
  image_width: z.number().nullable().optional(),
  image_height: z.number().nullable().optional(),
  /** The message this one answers (migration 3000); absent before it, null when none or deleted. */
  reply_to: z.string().nullable().optional(),
});
const profileRecord = z.object({
  id: z.string(),
  display_name: z.string(),
  username: z.string(),
  avatar_path: z.string().nullable().optional(),
  media_updated_at: z.string().nullable().optional(),
  /** A Katsodi bot (migration 2500): clients mark it and count it apart. */
  is_bot: z.boolean().optional(),
  /** Joined without an account (migration 3900). */
  is_guest: z.boolean().optional(),
});
/** A bot in the room now: its fandom bot or a visiting guest (migration 2500). */
const roomBotRecord = z.object({
  id: z.string(),
  username: z.string(),
  display_name: z.string(),
  role: z.enum(["fandom", "guest"]),
});
export type RoomBot = z.infer<typeof roomBotRecord>;
/** The room's bots, or [] when the bot migration is not applied. */
async function roomBots(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
): Promise<RoomBot[]> {
  const result = await client.rpc("room_bots", { p_room: id });
  if (result.error) return [];
  const parsed = z.array(roomBotRecord).safeParse(result.data);
  return parsed.success ? parsed.data.slice(0, 20) : [];
}
/** The caller's blocks; undefined before migration 3800, which also brings reports. */
async function blockedIds(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
): Promise<string[] | undefined> {
  const result = await client.rpc("my_blocked_ids");
  const parsed = z.array(z.string()).safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : undefined;
}
export const inviteRecord = z.object({
  id: z.string(),
  expires_at: z.string(),
  max_uses: z.number(),
  uses: z.number(),
  revoked_at: z.string().nullable(),
});
export type InviteMeta = z.infer<typeof inviteRecord>;
export type NetworkRoom = z.infer<typeof networkRoomRecord>;
export type RoomMessage = z.infer<typeof messageRecord>;
export const queueRecord = z.object({
  id: z.guid(),
  url: z.string(),
  added_by: z.string().nullable(),
  created_at: z.string(),
});
export type QueueItem = z.infer<typeof queueRecord>;
export type RoomSnapshot = {
  room: NetworkRoom;
  userId: string | null;
  joined: boolean;
  mediaEnabled?: boolean;
  members: z.infer<typeof memberRecord>[];
  /** Full rows. In a delta response, only messages newer than `after`. */
  messages: RoomMessage[];
  /** Present only in a delta response: the ordered ids of the current window. */
  messageIds?: string[];
  profiles: z.infer<typeof profileRecord>[];
  /** Whom the viewer has blocked; absent before migration 3800 (reports). */
  blocked?: string[];
  /** Bots in the room now (fandom rooms); absent before migration 2500. */
  bots?: RoomBot[];
  invites: InviteMeta[];
  /**
   * Shared YouTube timeline: undefined when sync is unavailable (not a
   * YouTube source, or the playback migration is not applied), null when no
   * one has started playback for the current source yet.
   */
  playback?: PlaybackState | null;
  /** Links waiting to play; undefined when the queue migration is absent. */
  queue?: QueueItem[];
  /**
   * Shared browser: undefined when Hyperbeam is not configured or the
   * migration is absent; null when no session is running.
   */
  browser?: SharedBrowser | null;
  /**
   * Room website: undefined when the site migration is absent; null when
   * no website is set.
   */
  site?: RoomSite | null;
  /**
   * Link demo: undefined when voice (LiveKit) is not configured or the demo
   * migration is absent; null when there is no current request or demo.
   */
  demo?: RoomDemo | null;
  /** Reactions, readiness and the countdown; undefined before migration 3700. */
  moments?: RoomMoments;
};
export const roomSiteRecord = z.object({
  url: z.string().url(),
  updated_at: z.string(),
});
export type RoomSite = z.infer<typeof roomSiteRecord>;
export const sharedBrowserRecord = z.object({
  embed_url: z.string().url(),
  current_url: z.string().nullable(),
  started_at: z.string(),
});
export type SharedBrowser = z.infer<typeof sharedBrowserRecord>;
const MESSAGE_WINDOW = 100;
async function roomQueue(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
  format: NetworkRoom["format"],
): Promise<QueueItem[] | undefined> {
  const result = await client
    .from("room_queue")
    .select("id,url,added_by,created_at")
    .eq("room_id", id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(format === "music" ? 300 : 50);
  if (result.error) return undefined;
  const parsed = z.array(queueRecord).safeParse(result.data);
  return parsed.success ? parsed.data : undefined;
}
async function roomBrowser(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
): Promise<SharedBrowser | null | undefined> {
  if (!hyperbeamKey()) return undefined;
  // A kick, a host losing rights or closing the room revoked the session:
  // a remaining member's refresh claims it once and ends it at Hyperbeam.
  const revoked = await client.rpc("claim_room_browser_revocation", {
    p_room: id,
  });
  if (revoked.error) return undefined;
  if (typeof revoked.data === "string")
    await deleteBrowserSession(revoked.data).catch(() => {});
  const result = await client.rpc("get_room_browser", { p_room: id });
  if (result.error) return undefined;
  const parsed = sharedBrowserRecord.nullable().safeParse(result.data);
  return parsed.success && (!parsed.data || safeEmbedUrl(parsed.data.embed_url))
    ? parsed.data
    : undefined;
}
async function roomSite(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
): Promise<RoomSite | null | undefined> {
  const result = await client
    .from("room_sites")
    .select("url,updated_at")
    .eq("room_id", id)
    .maybeSingle();
  if (result.error) return undefined;
  const parsed = roomSiteRecord.nullable().safeParse(result.data);
  return parsed.success ? parsed.data : undefined;
}
async function roomDemo(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
): Promise<RoomDemo | null | undefined> {
  if (!voiceConfig()) return undefined;
  const result = await client
    .from("room_demos")
    .select("*")
    .eq("room_id", id)
    .maybeSingle();
  if (result.error) return undefined;
  const parsed = demoRecord.nullable().safeParse(result.data);
  if (!parsed.success) return undefined;
  // Expired requests and demos whose sharer went silent are over.
  return parsed.data && demoCurrent(parsed.data) ? parsed.data : null;
}
/** Reads the shared timeline only for sources that can be synchronized. */
async function roomPlayback(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
  url: string,
): Promise<PlaybackState | null | undefined> {
  if (!syncSource(url)) return undefined;
  const result = await client.rpc("get_room_playback", { p_room: id });
  if (result.error) return undefined;
  const playback = playbackSchema.nullable().safeParse(result.data);
  return playback.success ? playback.data : undefined;
}
/**
 * Room state for the polling client. With `after` (the newest message id the
 * client already has), only the id window and newer full rows are returned, so
 * an idle room costs a single index scan instead of re-sending 100 messages.
 * The id window also carries deletions to the client.
 */
async function roomMessages(
  client: NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>,
  id: string,
  after?: string,
): Promise<Pick<RoomSnapshot, "messages" | "messageIds">> {
  const latest = (columns: string) =>
    client
      .from("room_messages")
      .select(columns)
      .eq("room_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGE_WINDOW);
  if (after) {
    const window = await latest("id");
    if (window.error) throw new Error("room_unavailable");
    const ids = z
      .array(z.object({ id: z.string() }))
      .parse(window.data)
      .map((row) => row.id);
    const known = ids.indexOf(after);
    if (known !== -1) {
      const fresh = ids.slice(0, known);
      const rows = fresh.length
        ? await client.from("room_messages").select("*").in("id", fresh)
        : { data: [], error: null };
      if (rows.error) throw new Error("room_unavailable");
      const byId = new Map(
        z
          .array(messageRecord)
          .parse(rows.data)
          .map((message) => [message.id, message]),
      );
      return {
        messages: fresh
          .reverse()
          .flatMap((messageId) => byId.get(messageId) ?? []),
        messageIds: ids.reverse(),
      };
    }
  }
  const full = await latest("*");
  if (full.error) throw new Error("room_unavailable");
  return { messages: z.array(messageRecord).parse(full.data).reverse() };
}
export async function roomSnapshot(
  id: string,
  after?: string,
): Promise<RoomSnapshot | null> {
  const { client, userId } = await currentViewer();
  if (!client) return null;
  let roomQuery = client.from("rooms").select("*").eq("id", id);
  if (!userId)
    roomQuery = roomQuery.eq("visibility", "public").is("closed_at", null);
  const roomResult = await roomQuery.maybeSingle();
  const room = networkRoomRecord.safeParse(roomResult.data);
  if (roomResult.error || !room.success) return null;
  const outside = {
    room: room.data,
    userId,
    joined: false,
    members: [],
    messages: [],
    profiles: [],
    invites: [],
  };
  if (!userId) return outside;
  const membership = await client
    .from("room_members")
    .select("*")
    .eq("room_id", id)
    .eq("status", "active");
  if (membership.error) throw new Error("membership_unavailable");
  // Everyone with access (names for the chat), and those in the room now.
  const memberships = z.array(membershipRow).parse(membership.data);
  if (!memberships.some((m) => m.user_id === userId)) return outside;
  const members = z
    .array(memberRecord)
    .parse(presentMembers(memberships, userId));
  const [
    chat,
    profilesResult,
    playback,
    queue,
    browser,
    site,
    demo,
    bots,
    moments,
    blocked,
  ] = await Promise.all([
      roomMessages(client, id, after),
      client
        .from("profiles")
        .select("*")
        .in(
          "id",
          memberships.map((m) => m.user_id),
        ),
      roomPlayback(client, id, room.data.url),
      roomQueue(client, id, room.data.format),
      roomBrowser(client, id),
      roomSite(client, id),
      roomDemo(client, id),
      roomBots(client, id),
      readMoments(client, id),
      blockedIds(client),
    ]);
  if (profilesResult.error) throw new Error("room_unavailable");
  // Bots who wrote in the chat window (guests may have left since): their
  // profiles too, so every message has a name and its bot mark. Only bot
  // profiles are readable this way (RLS); others simply do not come back.
  const known = new Set(memberships.map((m) => m.user_id));
  const authors = [
    ...new Set(
      chat.messages.map((m) => m.sender_id).filter((s) => !known.has(s)),
    ),
  ].slice(0, 50);
  const botAuthors = authors.length
    ? await client
        .from("profiles")
        .select("*")
        .in("id", authors)
        .eq("is_bot", true)
    : { data: [], error: null };
  const inviteResult =
    room.data.owner_id === userId
      ? await client
          .from("room_invites")
          .select("id,expires_at,max_uses,uses,revoked_at")
          .eq("room_id", id)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(20)
      : null;
  if (inviteResult?.error) throw new Error("invites_unavailable");
  const capabilities = await client.rpc("chat_media_capabilities");
  return {
    room: room.data,
    userId,
    joined: true,
    mediaEnabled: !capabilities.error && capabilities.data === true,
    invites: inviteResult ? inviteRecord.array().parse(inviteResult.data) : [],
    members,
    ...chat,
    profiles: z
      .array(profileRecord)
      .parse([
        ...(profilesResult.data ?? []),
        ...(botAuthors.error ? [] : (botAuthors.data ?? [])),
      ]),
    ...(bots.length ? { bots } : {}),
    ...(playback !== undefined ? { playback } : {}),
    ...(queue !== undefined ? { queue } : {}),
    ...(browser !== undefined ? { browser } : {}),
    ...(site !== undefined ? { site } : {}),
    ...(demo !== undefined ? { demo } : {}),
    ...(moments !== undefined ? { moments } : {}),
    ...(blocked !== undefined ? { blocked } : {}),
  };
}
