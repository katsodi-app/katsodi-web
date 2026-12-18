import { uuid } from "@/lib/server/contracts";
import { answerRoomInvite } from "@/lib/server/friend-room-invites";
import { nativeError, nativeOk, nativeRoute, readJsonObject } from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * `{ accept: boolean }` for an open invitation (migration 3600). Accepting
 * a private room's invitation admits the caller; answers `{ roomId }`
 * (null when declined). `not_found` once it ended or was answered.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ inviteId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { inviteId } = await params;
    const body = await readJsonObject(request);
    const keys = Object.keys(body);
    if (
      !uuid.safeParse(inviteId).success ||
      keys.length !== 1 ||
      keys[0] !== "accept" ||
      typeof body.accept !== "boolean"
    )
      return nativeError("invalid_request", requestId);
    const result = await answerRoomInvite(inviteId, body.accept);
    return result.ok
      ? nativeOk({ roomId: result.value }, requestId)
      : nativeError(result.code, requestId);
  });
}
