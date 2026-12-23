import { reportContent } from "@/lib/server/report-actions";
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
 * `{ type: "message" | "user" | "room", target, reason, note? }`: a report
 * to the administrator (migration 3800). The same report twice counts once.
 */
export async function POST(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const body = await readJsonObject(request);
    if (
      Object.keys(body).some(
        (key) => !["type", "target", "reason", "note"].includes(key),
      )
    )
      return nativeError("invalid_request", requestId);
    const result = await reportContent(
      initialResult,
      formFrom({
        type: body.type,
        target: body.target,
        reason: body.reason,
        note: body.note,
      }),
    );
    return result.status === "success"
      ? nativeOk({ ok: true }, requestId, 201)
      : nativeError(actionErrorCode(result), requestId);
  });
}
