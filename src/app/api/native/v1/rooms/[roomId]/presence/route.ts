import { setRoomPresence } from "@/lib/server/room-actions";
import { initialResult, uuid } from "@/lib/server/contracts";
import {
  actionErrorCode,
  formFrom,
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * One room at a time (migration 3100): `{ present: true }` when the client
 * shows the room, which takes the caller out of every other room's people
 * list; `{ present: false }` when it stops showing it. Before the migration
 * both succeed and change nothing.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    if (
      !uuid.safeParse(roomId).success ||
      Object.keys(body).length !== 1 ||
      typeof body.present !== "boolean"
    )
      return nativeError("invalid_request", requestId);
    const result = await setRoomPresence(
      initialResult,
      formFrom({ room: roomId, present: body.present ? "true" : "false" }),
    );
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
