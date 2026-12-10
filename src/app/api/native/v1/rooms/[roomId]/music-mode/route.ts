import { setRoomMusicMode } from "@/lib/server/room-actions";
import { initialResult, musicModeSchema, uuid } from "@/lib/server/contracts";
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
 * Owner/moderator of a music room: `{ mode: "synced" | "own" }`, one shared
 * player or everyone their own (migration 3400). Answers
 * `{ mode }`; `unavailable` before the migration.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    const mode = musicModeSchema.safeParse(body.mode);
    if (
      !uuid.safeParse(roomId).success ||
      Object.keys(body).length !== 1 ||
      !mode.success
    )
      return nativeError("invalid_request", requestId);
    const result = await setRoomMusicMode(
      initialResult,
      formFrom({ room: roomId, mode: mode.data }),
    );
    return result.status === "success"
      ? nativeOk({ mode: mode.data }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
