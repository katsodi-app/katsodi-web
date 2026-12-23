import { loadEvents } from "@/lib/server/events";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
import { nativeEvent } from "@/lib/server/native-events";
export const runtime = "nodejs";

/** Planned evenings to come (migration 4000); `unavailable` before it. */
export async function GET(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const list = await loadEvents();
    return list
      ? nativeOk(
          { serverTime: list.now, events: list.events.map(nativeEvent) },
          requestId,
        )
      : nativeError("unavailable", requestId);
  });
}
