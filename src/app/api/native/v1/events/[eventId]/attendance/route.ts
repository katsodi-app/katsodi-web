import { attendEvent } from "@/lib/server/events";
import {
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
import { eventErrorCode } from "@/lib/server/native-events";
export const runtime = "nodejs";

/** `{ going: boolean }`: "I'm coming", or not any more. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ eventId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const body = await readJsonObject(request);
    if (Object.keys(body).length !== 1 || typeof body.going !== "boolean")
      return nativeError("invalid_request", requestId);
    const result = await attendEvent((await params).eventId, body.going);
    return result.ok
      ? nativeOk({ going: body.going }, requestId)
      : nativeError(eventErrorCode(result), requestId);
  });
}
