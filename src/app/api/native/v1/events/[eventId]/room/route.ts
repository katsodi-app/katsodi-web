import { enterEventRoom, openEventRoom } from "@/lib/server/events";
import {
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
import { eventErrorCode } from "@/lib/server/native-events";
export const runtime = "nodejs";

/**
 * `{ open: boolean }`: the host opens the evening's room (true, from 30
 * minutes before the start), or anyone enters the open one (false).
 * Answers `{ roomId }`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ eventId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const body = await readJsonObject(request);
    if (Object.keys(body).length !== 1 || typeof body.open !== "boolean")
      return nativeError("invalid_request", requestId);
    const { eventId } = await params;
    const result = await (body.open ? openEventRoom : enterEventRoom)(eventId);
    return result.ok
      ? nativeOk({ roomId: result.value }, requestId)
      : nativeError(eventErrorCode(result), requestId);
  });
}
