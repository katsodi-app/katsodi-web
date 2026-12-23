"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  attendEvent,
  cancelEvent,
  changeEvent,
  deletePushSubscription,
  enterEventRoom,
  openEventRoom,
  planEvent,
  readNotices,
  savePushSubscription,
  type Outcome,
} from "./events";
import { answerRoomInvite } from "./friend-room-invites";
import { uuid, type ActionResult } from "./contracts";
import { pushEndpoint } from "./web-push";

// The website's forms for events and notifications (migration 4000). The
// rules live in events.ts and the database.

const failed = (code: ActionResult["code"]): ActionResult => ({
  status: "error",
  code,
});
const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const answer = (result: Outcome<unknown>, event: string): ActionResult => {
  if (!result.ok) return failed(result.code);
  revalidatePath("/events");
  revalidatePath(`/events/${event}`);
  return { status: "success", code: "saved" };
};

export async function createEvent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const result = await planEvent({
    title: text(form, "title"),
    description: text(form, "description"),
    starts_at: text(form, "starts_at"),
    format: text(form, "format"),
    visibility: text(form, "visibility"),
    fandom_id: text(form, "fandom_id"),
    url: text(form, "url"),
  });
  if (!result.ok) return failed(result.code);
  revalidatePath("/events");
  redirect(`/events/${result.value}`);
}

export async function editEvent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const id = text(form, "event");
  return answer(
    await changeEvent(id, {
      title: text(form, "title"),
      description: text(form, "description"),
      starts_at: text(form, "starts_at"),
    }),
    id,
  );
}

export async function calloffEvent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const id = text(form, "event");
  return answer(await cancelEvent(id), id);
}

export async function setAttendance(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const id = text(form, "event");
  return answer(await attendEvent(id, form.get("going") === "true"), id);
}

/** The host opens the evening's room and goes there. */
export async function openEvent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const result = await openEventRoom(text(form, "event"));
  if (!result.ok) return failed(result.code);
  redirect(`/room/${result.value}`);
}

export async function enterEvent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const result = await enterEventRoom(text(form, "event"));
  if (!result.ok) return failed(result.code);
  redirect(`/room/${result.value}`);
}

export async function markNoticesRead(): Promise<void> {
  await readNotices();
}

/** A friend's invitation to a room, answered from the notifications. */
export async function answerInvitation(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const invite = uuid.safeParse(form.get("invite"));
  if (!invite.success) return failed("invalid");
  const result = await answerRoomInvite(
    invite.data,
    form.get("accept") === "true",
  );
  if (!result.ok)
    return failed(result.code === "not_found" ? "inviteOver" : "failed");
  if (result.value) redirect(`/room/${result.value}`);
  revalidatePath("/notifications");
  return { status: "success", code: "saved" };
}

const browser = z.object({
  endpoint: z.string().refine((value) => !!pushEndpoint(value)),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  locale: z.enum(["ru", "en", "pl"]),
});
/** This browser agrees to push notifications for the signed-in account. */
export async function savePush(input: unknown): Promise<boolean> {
  const parsed = browser.safeParse(input);
  return parsed.success && (await savePushSubscription(parsed.data)).ok;
}
export async function removePush(endpoint: unknown): Promise<void> {
  if (typeof endpoint === "string" && endpoint.length <= 1024)
    await deletePushSubscription(endpoint);
}
