import { uuid } from "@/lib/server/contracts";
import { inviteFriendToRoom } from "@/lib/server/friend-room-invites";
import { nativeError, nativeOk, nativeRoute, readJsonObject } from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * `{ friendId }`: invites a friend to this room (migration 3600). Any member
 * of a public room, the owner and moderators of a private one. The friend's
 * app shows it for 3 minutes. Answers `{ expiresAt }`; `access_denied` for a
 * person who is not a friend or cannot be invited (one answer for all),
 * `rate_limited` when asked again within 20 s or for too many friends.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    const keys = Object.keys(body);
    if (
      !uuid.safeParse(roomId).success ||
      keys.length !== 1 ||
      keys[0] !== "friendId" ||
      !uuid.safeParse(body.friendId).success
    )
      return nativeError("invalid_request", requestId);
    const result = await inviteFriendToRoom(roomId, body.friendId as string);
    return result.ok
      ? nativeOk({ expiresAt: result.value }, requestId, 201)
      : nativeError(result.code, requestId);
  });
}
