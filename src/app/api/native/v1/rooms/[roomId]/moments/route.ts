import { roomMoments } from "@/lib/server/room-moments";
import { uuid } from "@/lib/server/contracts";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * Reactions of the last seconds, who has the video loaded and the countdown
 * (migration 3700): the light part of the room, also inside the snapshot.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    if (!uuid.safeParse(roomId).success)
      return nativeError("not_found", requestId);
    const moments = await roomMoments(roomId);
    return moments
      ? nativeOk(moments, requestId)
      : nativeError("not_found", requestId);
  });
}
