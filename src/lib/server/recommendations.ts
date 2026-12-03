import "server-only";
import { z } from "zod";
import type { serverSupabase } from "@/lib/supabase/server";
import type { Taste } from "@/lib/recommend";

type Client = NonNullable<Awaited<ReturnType<typeof serverSupabase>>>;

const weights = z.record(z.string(), z.coerce.number());
const signalsRecord = z.object({
  fandoms: weights,
  sites: weights,
  formats: weights,
  rooms: z.record(
    z.string(),
    z.object({
      minutes: z.coerce.number(),
      last: z.string().nullable().optional(),
    }),
  ),
  followed: z.array(z.string()).nullable(),
  friends_live: weights,
});

export type RecommendationInputs = {
  /** The signed-in caller's history (null for guests or before migration 2900). */
  account: Taste | null;
  /** People in each open public room now. */
  live: Record<string, number>;
};

/**
 * What recommendations learn from on the server: the account's own signals
 * and how busy public rooms are. Each part is empty when its function is
 * missing (migration 2900 not applied) or fails, so the list still works.
 */
export async function recommendationInputs(
  client: Client,
  signedIn: boolean,
): Promise<RecommendationInputs> {
  const [signals, live] = await Promise.all([
    signedIn
      ? client.rpc("recommendation_signals").then(
          (r) => r,
          () => ({ data: null, error: true }),
        )
      : Promise.resolve({ data: null, error: null }),
    client.rpc("public_room_live").then(
      (r) => r,
      () => ({ data: null, error: true }),
    ),
  ]);
  const parsed = signalsRecord.safeParse(signals.data);
  const liveParsed = weights.safeParse(live.data);
  return {
    account:
      !signals.error && parsed.success
        ? {
            fandoms: parsed.data.fandoms,
            sites: parsed.data.sites,
            formats: parsed.data.formats,
            rooms: Object.fromEntries(
              Object.entries(parsed.data.rooms).map(([id, r]) => [
                id,
                { minutes: r.minutes, last: r.last ?? undefined },
              ]),
            ),
            followed: parsed.data.followed ?? [],
            friendsLive: parsed.data.friends_live,
          }
        : null,
    live: !live.error && liveParsed.success ? liveParsed.data : {},
  };
}
