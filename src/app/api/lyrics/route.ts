import { z } from "zod";
import { findLyrics } from "@/lib/server/lyrics";
import { currentAccount } from "@/lib/supabase/server";
export const runtime = "nodejs";

const query = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().max(120).default(""),
  duration: z.coerce.number().min(0).max(172800).default(0),
});

/**
 * Lyrics for the track playing in a music room on the site, from LRCLIB:
 * `{ lyrics: { synced, plain, instrumental } | null }`, as the apps get them
 * from /api/native/v1/lyrics. Signed-in accounts only: not an open proxy.
 */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const parsed = query.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return Response.json({ error: "invalid" }, { status: 400, headers });
  try {
    const { client, user } = await currentAccount();
    if (!client || !user)
      return Response.json({ error: "auth" }, { status: 401, headers });
    const { title, artist, duration } = parsed.data;
    return Response.json(
      { lyrics: await findLyrics(title, artist, duration) },
      { headers },
    );
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
