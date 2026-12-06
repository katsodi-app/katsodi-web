import { updateRoomSite } from "@/lib/server/room-actions";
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
 * The room's website, opened separately on each device (the website's
 * "Website" stage): `{ "url": "https://…" }` sets it, `{ "url": "" }` closes
 * it. The website's own action validates the link; the database checks the
 * caller's owner/moderator role. The room snapshot carries it as `site`.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const body = await readJsonObject(request);
    if (Object.keys(body).join(",") !== "url" || typeof body.url !== "string")
      return nativeError("invalid_request", requestId);
    const result = await updateRoomSite(
      initialResult,
      formFrom({ room: roomId, url: body.url }),
    );
    return result.status === "success"
      ? nativeOk({ saved: true }, requestId)
      : nativeError(actionErrorCode(result), requestId);
  });
}

/** The same as PUT, for clients whose HTTP layer has no PUT. */
export const POST = PUT;
