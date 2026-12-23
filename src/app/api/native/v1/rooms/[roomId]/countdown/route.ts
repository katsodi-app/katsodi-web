import {
  cancelCountdown,
  finishCountdown,
  startCountdown,
} from "@/lib/server/moment-actions";
import { initialResult } from "@/lib/server/contracts";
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
 * The shared 3-2-1 start (migration 3700). `{ action: "start", source }` and
 * `{ action: "cancel" }` for the owner and moderators; at zero any member's
 * app sends `{ action: "finish", countdown }` and the first one starts the
 * room's timeline.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    const keys = Object.keys(body).sort().join();
    const result =
      body.action === "start" && keys === "action,source"
        ? await startCountdown(
            initialResult,
            formFrom({ room: roomId, source: body.source }),
          )
        : body.action === "cancel" && keys === "action"
          ? await cancelCountdown(initialResult, formFrom({ room: roomId }))
          : body.action === "finish" && keys === "action,countdown"
            ? await finishCountdown(
                initialResult,
                formFrom({ room: roomId, countdown: body.countdown }),
              )
            : null;
    if (!result) return nativeError("invalid_request", requestId);
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
