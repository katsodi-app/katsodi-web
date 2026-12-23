import "server-only";
import { z } from "zod";
import {
  currentAccount,
  currentActor,
  serverSupabase,
} from "@/lib/supabase/server";
import { eventSchema, eventsSchema, type RoomEvent } from "@/lib/events";
import { noticesSchema, type Notices } from "@/lib/notices";
import { fandomIdSchema } from "@/lib/rooms";
import { inspectSource } from "@/lib/providers";
import { uuid, type ActionResult } from "./contracts";

/**
 * Events and notifications (migration 4000) for the website's actions and
 * the native API alike. The database decides who may do what.
 */
export type Outcome<T> =
  { ok: true; value: T } | { ok: false; code: NonNullable<ActionResult["code"]> };
const no = (code: NonNullable<ActionResult["code"]>) =>
  ({ ok: false, code }) as const;

async function call(
  name: string,
  args: Record<string, unknown> = {},
  caller = currentAccount,
): Promise<Outcome<unknown>> {
  const { client, user } = await caller();
  if (!client) return no("unconfigured");
  if (!user) return no("auth");
  try {
    const { data, error } = await client.rpc(name, args);
    if (!error) return { ok: true, value: data };
    const has = (text: string) => error.message.includes(text);
    return no(
      error.code === "PGRST202"
        ? "mediaUnavailable"
        : has("slow_down")
          ? "rateLimit"
          : has("event_time")
            ? "eventTime"
            : has("event_limit")
              ? "eventLimit"
              : has("invalid_request")
                ? "invalid"
                : has("account_suspended")
                  ? "suspended"
                  : "failed",
    );
  } catch {
    return no("failed");
  }
}
const ids = (result: Outcome<unknown>): Outcome<string> => {
  if (!result.ok) return result;
  const id = uuid.safeParse(result.value);
  return id.success ? { ok: true, value: id.data } : no("failed");
};

/** Events to come; undefined before the migration. */
export async function loadEvents(): Promise<
  { now: string; events: RoomEvent[] } | undefined
> {
  const client = await serverSupabase();
  if (!client) return undefined;
  try {
    const { data, error } = await client.rpc("list_events");
    const parsed = eventsSchema.safeParse(data);
    return !error && parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
export async function loadEvent(id: string): Promise<RoomEvent | null> {
  const client = await serverSupabase();
  if (!client || !uuid.safeParse(id).success) return null;
  try {
    const { data, error } = await client.rpc("get_event", { p_event: id });
    const parsed = eventSchema.safeParse(data);
    return !error && parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const words = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500),
  starts_at: z.iso.datetime({ offset: true }),
});
const plan = words.extend({
  format: z.enum(["video", "music"]),
  visibility: z.enum(["public", "link"]),
  fandom_id: z.union([z.literal(""), fandomIdSchema]),
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((url) => !url || !!inspectSource(url)),
});

export async function planEvent(input: unknown): Promise<Outcome<string>> {
  const e = plan.safeParse(input);
  if (!e.success) return no("invalid");
  return ids(
    await call("create_event", {
      p_title: e.data.title,
      p_description: e.data.description,
      p_starts_at: e.data.starts_at,
      p_format: e.data.format,
      p_visibility: e.data.visibility,
      p_fandom: e.data.fandom_id || null,
      p_url: e.data.url,
    }),
  );
}
export async function changeEvent(
  id: string,
  input: unknown,
): Promise<Outcome<unknown>> {
  const e = words.safeParse(input);
  if (!e.success || !uuid.safeParse(id).success) return no("invalid");
  return call("update_event", {
    p_event: id,
    p_title: e.data.title,
    p_description: e.data.description,
    p_starts_at: e.data.starts_at,
  });
}
const about = async (name: string, id: string, args = {}) =>
  uuid.safeParse(id).success
    ? call(name, { p_event: id, ...args })
    : no("invalid");
export const cancelEvent = (id: string) => about("cancel_event", id);
export const attendEvent = (id: string, going: boolean) =>
  about("attend_event", id, { p_going: going });
/** The host opens the evening's room; returns it. */
export const openEventRoom = async (id: string) =>
  ids(await about("open_event_room", id));
/** Into the open room, a guest too where it admits them; returns it. */
export const enterEventRoom = async (id: string) =>
  uuid.safeParse(id).success
    ? ids(await call("enter_event_room", { p_event: id }, currentActor))
    : no("invalid");

export async function loadNotices(): Promise<Outcome<Notices>> {
  const result = await call("my_notifications");
  if (!result.ok) return result;
  const parsed = noticesSchema.safeParse(result.value);
  return parsed.success ? { ok: true, value: parsed.data } : no("failed");
}
export const readNotices = () => call("read_notifications");
export const savePushSubscription = (browser: {
  endpoint: string;
  p256dh: string;
  auth: string;
  locale: string;
}) =>
  call("save_push_subscription", {
    p_endpoint: browser.endpoint,
    p_p256dh: browser.p256dh,
    p_auth: browser.auth,
    p_locale: browser.locale,
  });
export const deletePushSubscription = (endpoint: string) =>
  call("delete_push_subscription", { p_endpoint: endpoint });
