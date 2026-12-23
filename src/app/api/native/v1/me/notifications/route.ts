import { loadNotices, readNotices } from "@/lib/server/events";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
import { eventErrorCode } from "@/lib/server/native-events";
export const runtime = "nodejs";

/**
 * The caller's notifications (migration 4000), newest first. The apps ask
 * while they run and show new ones themselves; friends' invitations also
 * come from /me/invitations, where they can be answered.
 */
export async function GET(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const result = await loadNotices();
    if (!result.ok) return nativeError(eventErrorCode(result), requestId);
    return nativeOk(
      {
        serverTime: new Date().toISOString(),
        unread: result.value.unread,
        notifications: result.value.items.map((item) => ({
          id: item.id,
          kind: item.kind,
          eventId: item.data.event_id ?? null,
          title: item.data.title ?? null,
          startsAt: item.data.starts_at ?? null,
          createdAt: item.created_at,
          read: item.read,
        })),
      },
      requestId,
    );
  });
}

/** Everything is read. */
export async function DELETE(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const result = await readNotices();
    return result.ok
      ? nativeOk({ ok: true }, requestId)
      : nativeError(eventErrorCode(result), requestId);
  });
}
