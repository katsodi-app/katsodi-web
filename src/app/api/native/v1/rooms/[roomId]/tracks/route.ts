import { z } from "zod";
import { uuid } from "@/lib/server/contracts";
import { roomSource } from "@/lib/server/room-player";
import { mediaDetails } from "@/lib/server/media-details";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
import { currentAccount } from "@/lib/supabase/server";
export const runtime = "nodejs";

const pageQuery = z.object({
  offset: z.coerce.number().int().min(0).max(299).default(0),
  limit: z.coerce.number().int().min(1).max(40).default(40),
});

/**
 * Title, artists, cover and length for a window of the room's queue (a
 * music room's track list), for active members only: only links already
 * in the room are looked up, through the providers' official oEmbed or
 * Spotify's widget (media-details). `{ items: [{ id, details }], total }`.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    const query = pageQuery.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!uuid.safeParse(roomId).success)
      return nativeError("not_found", requestId);
    if (!query.success) return nativeError("invalid_request", requestId);
    const source = await roomSource(roomId);
    if (source === "auth") return nativeError("auth_required", requestId);
    if (source === null) return nativeError("not_found", requestId);
    const { client } = await currentAccount();
    if (!client) return nativeError("auth_required", requestId);
    const queue = await client
      .from("room_queue")
      .select("id,url")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(300);
    if (queue.error) return nativeError("unavailable", requestId);
    const rows = z
      .array(z.object({ id: z.guid(), url: z.string().max(2048) }))
      .safeParse(queue.data);
    if (!rows.success) return nativeError("unavailable", requestId);
    const slice = rows.data.slice(
      query.data.offset,
      query.data.offset + query.data.limit,
    );
    // Up to 12 lookups at once, each starting as soon as one ends (a slow
    // provider no longer holds up a whole batch); answers are cached 10 minutes.
    const found: unknown[] = new Array(slice.length).fill(null);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(12, slice.length) }, async () => {
        while (next < slice.length) {
          const i = next++;
          found[i] = await mediaDetails(slice[i].url).catch(() => null);
        }
      }),
    );
    const items = slice.map((row, i) => ({ id: row.id, details: found[i] }));
    return nativeOk({ items, total: rows.data.length }, requestId);
  });
}
