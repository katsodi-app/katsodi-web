import { z } from "zod";
import { searchVideos } from "@/lib/server/video-search";
import { currentAccount } from "@/lib/supabase/server";
export const runtime = "nodejs";

const query = z.object({ q: z.string().trim().min(2).max(120) });

/**
 * Videos for a room's Search tab on the website: `{ videos: [...] }` from
 * YouTube and Rutube, the same lookup the apps use
 * (/api/native/v1/search). Signed-in accounts only: not an open proxy.
 */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const parsed = query.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return Response.json({ error: "invalid" }, { status: 400, headers });
  const { client, user } = await currentAccount();
  if (!client)
    return Response.json({ error: "unconfigured" }, { status: 503, headers });
  if (!user) return Response.json({ error: "auth" }, { status: 401, headers });
  return Response.json(
    { videos: await searchVideos(parsed.data.q) },
    { headers },
  );
}
