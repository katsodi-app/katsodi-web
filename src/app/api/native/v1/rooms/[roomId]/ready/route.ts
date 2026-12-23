import { setRoomReady } from "@/lib/server/moment-actions";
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

/** `{ source, ready }`: this device has the room's current video loaded, or not. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    if (
      Object.keys(body).sort().join() !== "ready,source" ||
      typeof body.ready !== "boolean"
    )
      return nativeError("invalid_request", requestId);
    const result = await setRoomReady(
      initialResult,
      formFrom({
        room: roomId,
        source: body.source,
        ready: body.ready ? "1" : "0",
      }),
    );
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}
