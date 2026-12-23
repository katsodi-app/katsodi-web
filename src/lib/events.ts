import { z } from "zod";

/** Planned evenings (migration 4000). */
export const eventSchema = z.object({
  id: z.guid(),
  title: z.string(),
  description: z.string(),
  format: z.enum(["video", "music"]),
  visibility: z.enum(["public", "link"]),
  fandom_id: z.string().nullable(),
  url: z.string(),
  starts_at: z.string(),
  cancelled: z.boolean(),
  opened: z.boolean(),
  room_open: z.boolean(),
  /** The open room, when anyone may see it. */
  public_room: z.guid().nullable(),
  host_name: z.string(),
  host_id: z.guid().nullable(),
  mine: z.boolean(),
  going: z.boolean(),
  count: z.coerce.number(),
});
export type RoomEvent = z.infer<typeof eventSchema>;
export const eventsSchema = z.object({
  now: z.string(),
  events: z.array(eventSchema),
});

/** The host opens the room from 30 minutes before the start to 3 hours after. */
export function canOpenRoom(startsAt: string, now: number): boolean {
  const start = Date.parse(startsAt);
  return now >= start - 30 * 60_000 && now <= start + 3 * 60 * 60_000;
}

/** "in 2 hours", "in 3 days", "20 minutes ago" in the reader's language. */
export function relativeTime(at: string, now: number, locale: string): string {
  const minutes = Math.round((Date.parse(at) - now) / 60_000);
  const [value, unit]: [number, Intl.RelativeTimeFormatUnit] =
    Math.abs(minutes) < 60
      ? [minutes, "minute"]
      : Math.abs(minutes) < 36 * 60
        ? [Math.round(minutes / 60), "hour"]
        : [Math.round(minutes / 1440), "day"];
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
    value,
    unit,
  );
}
