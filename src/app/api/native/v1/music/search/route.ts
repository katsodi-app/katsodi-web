import { z } from "zod";
import { searchTracks } from "@/lib/server/music-search";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
import { currentAccount } from "@/lib/supabase/server";
export const runtime = "nodejs";

const query = z.object({ q: z.string().trim().min(2).max(120) });

/**
 * Tracks to add to a music room: `{ tracks: [{ source, url, title, artist,
 * cover, duration }] }` from YouTube Music's songs and SoundCloud,
 * interleaved. Signed-in accounts only (it is not an open proxy).
 */
export async function GET(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const { client, user } = await currentAccount();
    if (!client) return nativeError("not_configured", requestId);
    if (!user) return nativeError("auth_required", requestId);
    const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return nativeError("invalid_request", requestId);
    return nativeOk({ tracks: await searchTracks(parsed.data.q) }, requestId);
  });
}
