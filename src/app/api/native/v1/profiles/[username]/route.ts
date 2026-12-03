import { currentAccount } from "@/lib/supabase/server";
import { loadProfile } from "@/lib/server/public-profile";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
export const runtime = "nodejs";

type Client = NonNullable<Awaited<ReturnType<typeof currentAccount>>["client"]>;

/** Seconds with this friend (my_friend_time), or null. Never fails the profile. */
async function togetherWith(client: Client, id: string): Promise<number | null> {
  try {
    const { data, error } = await client.rpc("my_friend_time");
    if (error || !Array.isArray(data)) return null;
    const row = data.find((r: { user_id?: unknown }) => r?.user_id === id);
    return typeof row?.seconds === "number" ? row.seconds : null;
  } catch {
    return null;
  }
}

/**
 * A profile the caller may see (yourself or someone you share an active
 * room with), as on the website: name, bio, level and achievements,
 * fandoms, time in rooms (stats). Someone else's profile also carries
 * `together`: seconds the two of you spent in the same room (null when
 * not friends or before migration 2900). Missing and hidden are both 404.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  return nativeRoute(request, "required", async (requestId) => {
    const { username } = await params;
    const { client, user } = await currentAccount();
    if (!client) return nativeError("not_configured", requestId);
    if (!user) return nativeError("auth_required", requestId);
    const profile = await loadProfile(client, username.toLowerCase());
    if (!profile) return nativeError("not_found", requestId);
    const self = profile.id === user.id;
    return nativeOk(
      { ...profile, self, together: self ? null : await togetherWith(client, profile.id) },
      requestId,
    );
  });
}
