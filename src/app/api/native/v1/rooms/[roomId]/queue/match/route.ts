import { uuid } from "@/lib/server/contracts";
import { canonicalMusicLink } from "@/lib/server/music-link-resolve";
import { MATCH_BATCH, matchTracks, spotifyList } from "@/lib/server/spotify-match";
import { nativeError, nativeOk, nativeRoute, readJsonObject } from "@/lib/server/native-api";
import { currentAccount } from "@/lib/supabase/server";
export const runtime = "nodejs";

/**
 * A Spotify track, album or playlist as YouTube versions, a few tracks a
 * call: `{ "url": "…", "from": 0 }` → `{ total, from, tracks: [{ spotify,
 * url, title, artists, matched }], playlist }`. The app calls it again
 * from `from + tracks.length` until `done`, showing how far it got, then
 * queues the links with POST …/queue `{ "urls": [...] }`. Read-only;
 * active members of an open music room only (it is not an open search).
 */
export async function POST(request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  return nativeRoute(request, "required", async (requestId) => {
    const { roomId } = await params;
    if (!uuid.safeParse(roomId).success) return nativeError("not_found", requestId);
    const body = await readJsonObject(request);
    const from = typeof body.from === "number" && Number.isInteger(body.from) ? body.from : 0;
    if (typeof body.url !== "string" || body.url.length > 4096 || from < 0 || from > 1000)
      return nativeError("invalid_request", requestId);
    const { client, user } = await currentAccount();
    if (!client) return nativeError("not_configured", requestId);
    if (!user) return nativeError("auth_required", requestId);
    const [roomResult, membership] = await Promise.all([
      client.from("rooms").select("format,closed_at").eq("id", roomId).maybeSingle(),
      client
        .from("room_members")
        .select("user_id")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .eq("status", "active")
        .maybeSingle(),
    ]);
    if (roomResult.error || membership.error || !roomResult.data || roomResult.data.closed_at || !membership.data)
      return nativeError("not_found", requestId);
    if (roomResult.data.format !== "music") return nativeError("invalid_request", requestId);
    const link = await canonicalMusicLink(body.url);
    const list = link ? await spotifyList(link) : null;
    if (!list) return nativeError("not_found", requestId);
    const batch = list.tracks.slice(from, from + MATCH_BATCH);
    const tracks = await matchTracks(batch);
    return nativeOk(
      {
        total: list.tracks.length,
        from,
        tracks,
        done: from + batch.length >= list.tracks.length,
        ...(from === 0 && list.playlist ? { playlist: list.playlist } : {}),
      },
      requestId,
    );
  });
}
