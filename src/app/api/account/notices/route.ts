import { loadNotices } from "@/lib/server/events";
import { pushKeys } from "@/lib/server/web-push";

/**
 * The signed-in person's notifications (migration 4000) for the bell, and
 * the public key for push. `null` when there is nobody or no such service.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const notices = await loadNotices();
  return Response.json(
    notices.ok
      ? { ...notices.value, pushKey: pushKeys()?.publicKey ?? null }
      : null,
    { headers },
  );
}
