import { pingRoomOccupancy } from "@/lib/server/room-actions";
import { pingRoomPresence } from "@/lib/server/progression-actions";
import { initialResult } from "@/lib/server/contracts";
import {
  actionErrorCode,
  formFrom,
  nativeError,
  nativeOk,
  nativeRoute,
} from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * Keeps the room counted as occupied while the client shows it, and counts
 * the caller's time in it (room_presence_ping: hours on the profile, time
 * with friends, XP) as the website's presence heartbeat does. The time part
 * is best effort and never fails the ping.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const form = formFrom({ room: roomId });
    const [result] = await Promise.all([
      pingRoomOccupancy(initialResult, form),
      pingRoomPresence(initialResult, formFrom({ room: roomId })).catch(() => null),
    ]);
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
