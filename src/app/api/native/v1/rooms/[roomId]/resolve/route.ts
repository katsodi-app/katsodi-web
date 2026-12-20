import { uuid } from "@/lib/server/contracts";
import { resolveMediaForRoom } from "@/lib/server/media-resolve";
import { canonicalMusicLink } from "@/lib/server/music-link-resolve";
import {
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * "Add to room" preview for the apps: `{ "url": "…" }` → `{ media }`, the
 * shared registry's answer (status, provider, mediaType, official embed,
 * per-client support, limitations) and oEmbed details. Active members of
 * an open room only; the link goes in the body, never the query.
 * Read-only: adding still uses POST …/queue with its own checks.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    if (!uuid.safeParse(roomId).success)
      return nativeError("not_found", requestId);
    const body = await readJsonObject(request);
    const keys = Object.keys(body);
    if (
      keys.length !== 1 ||
      keys[0] !== "url" ||
      typeof body.url !== "string" ||
      body.url.length > 4096
    )
      return nativeError("invalid_request", requestId);
    const media = await resolveMediaForRoom(roomId, (await canonicalMusicLink(body.url)) ?? body.url);
    if (media === "auth") return nativeError("auth_required", requestId);
    if (media === null) return nativeError("not_found", requestId);
    return nativeOk({ media }, requestId);
  });
}
