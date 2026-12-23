import { z } from "zod";
import { messages, type Locale } from "./i18n";

/** Notifications (migration 4000): one list for every device of a person. */
export const noticeKinds = [
  "event_soon",
  "event_open",
  "event_moved",
  "event_cancelled",
  "room_invite",
] as const;
export const noticeSchema = z.object({
  id: z.guid(),
  kind: z.enum(noticeKinds),
  data: z.object({
    event_id: z.guid().nullish(),
    title: z.string().nullish(),
    starts_at: z.string().nullish(),
    room_id: z.guid().nullish(),
    invite_id: z.guid().nullish(),
    room_name: z.string().nullish(),
    from_name: z.string().nullish(),
  }),
  created_at: z.string(),
  expires_at: z.string(),
  read: z.boolean(),
});
export type Notice = z.infer<typeof noticeSchema>;
export const noticesSchema = z.object({
  unread: z.coerce.number(),
  items: z.array(noticeSchema),
});
export type Notices = z.infer<typeof noticesSchema>;

/** What a notice says, in the reader's language, and where it leads. */
export function noticeText(
  notice: Pick<Notice, "kind" | "data">,
  locale: Locale,
): { title: string; body: string; url: string } {
  const n = messages[locale].notices;
  const fill = (text: string) =>
    text
      .replace("{title}", notice.data.title ?? "")
      .replace("{name}", notice.data.from_name ?? "")
      .replace("{room}", notice.data.room_name ?? "");
  return {
    title: fill(n[`${notice.kind}_title`]),
    body: fill(n[`${notice.kind}_body`]),
    url:
      notice.kind !== "room_invite" && notice.data.event_id
        ? `/events/${notice.data.event_id}`
        : "/notifications",
  };
}
