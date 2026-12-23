import { roomMoments } from "@/lib/server/room-moments";
import { uuid } from "@/lib/server/contracts";

/**
 * Reactions, readiness and the countdown alone: a "moment" signal asks for
 * these without reading the whole room again.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const headers = { "Cache-Control": "private, no-store" };
  const { roomId } = await params;
  const moments = uuid.safeParse(roomId).success
    ? await roomMoments(roomId).catch(() => undefined)
    : undefined;
  return moments
    ? Response.json(moments, { headers })
    : Response.json({ error: "unavailable" }, { status: 404, headers });
}
