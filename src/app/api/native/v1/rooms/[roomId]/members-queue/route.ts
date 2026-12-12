import { setRoomMembersQueue } from "@/lib/server/room-actions";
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
 * Owner/moderator of a music room: `{ open: boolean }`, whether members add
 * and play tracks (true) or only the hosts do (migration 3500). The queue
 * stays. Answers `{ open }`; `unavailable` before the migration.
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
      typeof body.open !== "boolean"
    )
      return nativeError("invalid_request", requestId);
    const result = await setRoomMembersQueue(
      initialResult,
      formFrom({ room: roomId, open: String(body.open) }),
    );
    return result.status === "success"
      ? nativeOk({ open: body.open }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
