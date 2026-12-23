import "server-only";
import type { RoomEvent } from "@/lib/events";
import type { Outcome } from "./events";
import { actionErrorCode, type NativeErrorCode } from "./native-api";

/** An event as the apps read it. */
export const nativeEvent = (e: RoomEvent) => ({
  id: e.id,
  title: e.title,
  description: e.description,
  format: e.format,
  visibility: e.visibility,
  startsAt: e.starts_at,
  hostName: e.host_name,
  mine: e.mine,
  going: e.going,
  count: e.count,
  roomOpen: e.room_open,
});
export const eventErrorCode = (
  result: Extract<Outcome<unknown>, { ok: false }>,
): NativeErrorCode =>
  result.code === "eventTime" || result.code === "eventLimit"
    ? "invalid_request"
    : actionErrorCode({ status: "error", code: result.code });
