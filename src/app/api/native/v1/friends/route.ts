import { z } from "zod";
import { currentAccount } from "@/lib/supabase/server";
import { nativeError, nativeOk, nativeRoute } from "@/lib/server/native-api";
export const runtime = "nodejs";

const person = z.object({
  id: z.guid(),
  username: z.string(),
  display_name: z.string(),
  since: z.string().optional(),
});
const request = z.object({
  id: z.guid(),
  user_id: z.guid(),
  username: z.string(),
  display_name: z.string(),
  created_at: z.string(),
});
const friendTime = z.array(
  z.object({ user_id: z.string(), seconds: z.coerce.number() }),
);
const overview = z.object({
  friends: z.array(person),
  incoming: z.array(request),
  outgoing: z.array(request),
  blocked: z.array(person),
});

/**
 * The caller's friends, requests both ways and blocked people: the same
 * friends_overview RPC as the website's friends page. 503 until the
 * friends migration is applied. Each friend has `seconds` spent in the same
 * room (my_friend_time, migration 2900; 0 without it), most first.
 */
export async function GET(request_: Request) {
  return nativeRoute(request_, "required", async (requestId) => {
    const { client, user } = await currentAccount();
    if (!client) return nativeError("not_configured", requestId);
    if (!user) return nativeError("auth_required", requestId);
    const [{ data, error }, time] = await Promise.all([
      client.rpc("friends_overview"),
      Promise.resolve(client.rpc("my_friend_time")).catch(() => ({ data: null, error: true })),
    ]);
    const parsed = overview.safeParse(data);
    if (error || !parsed.success) return nativeError("unavailable", requestId);
    const times = friendTime.safeParse(time.data);
    const seconds = new Map(
      !time.error && times.success ? times.data.map((r) => [r.user_id, r.seconds]) : [],
    );
    return nativeOk(
      {
        ...parsed.data,
        friends: parsed.data.friends
          .map((f) => ({ ...f, seconds: seconds.get(f.id) ?? 0 }))
          .sort((a, b) => b.seconds - a.seconds),
      },
      requestId,
    );
  });
}
