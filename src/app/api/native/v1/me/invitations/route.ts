import { myRoomInvites } from "@/lib/server/friend-room-invites";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * The caller's open room invitations from friends (migration 3600), newest
 * first: each with the room, who sent it and when it ends (3 minutes after).
 * The apps ask every few seconds; `unavailable` before the migration.
 */
export async function GET(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const result = await myRoomInvites();
    if (!result.ok) return nativeError(result.code, requestId);
    return nativeOk(
      {
        // The apps count the 3 minutes from this, not from their own clock.
        serverTime: new Date().toISOString(),
        invitations: result.value.map((i) => ({
          id: i.id,
          roomId: i.room_id,
          roomName: i.room_name,
          roomFormat: i.room_format,
          fromId: i.from_id,
          fromUsername: i.from_username,
          fromDisplayName: i.from_display_name,
          createdAt: i.created_at,
          expiresAt: i.expires_at,
        })),
      },
      requestId,
    );
  });
}
