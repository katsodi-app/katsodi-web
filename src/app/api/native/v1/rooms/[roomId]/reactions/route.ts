import { sendReaction } from "@/lib/server/moment-actions";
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

/** `{ reaction }`: one of the ten reactions everyone sees (migration 3700). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    if (Object.keys(body).join() !== "reaction")
      return nativeError("invalid_request", requestId);
    const result = await sendReaction(
      initialResult,
      formFrom({ room: roomId, reaction: body.reaction }),
    );
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId, 201)
      : nativeError(actionErrorCode(result), requestId);
  });
}
