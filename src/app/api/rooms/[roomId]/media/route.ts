import { currentAccount } from "@/lib/supabase/server";
import { uuid } from "@/lib/server/contracts";
import { mediaDetails } from "@/lib/server/media-details";
export const runtime = "nodejs";
/**
 * "Now playing" details for an active member's room source, or with
 * `?url=` for one of the room's queued tracks (a music room where everyone
 * plays their own).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const headers = { "Cache-Control": "private, no-store" };
  const { roomId } = await params;
  if (!uuid.safeParse(roomId).success)
    return Response.json({ error: "unavailable" }, { status: 404, headers });
  try {
    const { client, user } = await currentAccount();
    if (!client || !user)
      return Response.json({ error: "auth" }, { status: 401, headers });
    const [room, member] = await Promise.all([
      client
        .from("rooms")
        .select("url,closed_at")
        .eq("id", roomId)
        .maybeSingle(),
      client
        .from("room_members")
        .select("user_id")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .eq("status", "active")
        .maybeSingle(),
    ]);
    if (
      room.error ||
      !room.data ||
      room.data.closed_at ||
      member.error ||
      !member.data
    )
      return Response.json({ error: "unavailable" }, { status: 404, headers });
    const asked = new URL(request.url).searchParams.get("url");
    let source = room.data.url;
    if (asked && asked !== room.data.url) {
      const queued = await client
        .from("room_queue")
        .select("id")
        .eq("room_id", roomId)
        .eq("url", asked.slice(0, 2048))
        .limit(1)
        .maybeSingle();
      if (queued.error || !queued.data)
        return Response.json(
          { error: "unavailable" },
          { status: 404, headers },
        );
      source = asked;
    }
    const details = await mediaDetails(source);
    return Response.json({ details }, { headers });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
