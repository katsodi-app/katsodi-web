import { currentAccount } from "@/lib/supabase/server";
import { networkRoomRecord, type NetworkRoom } from "./network-data";
import { recommendationInputs } from "./recommendations";

/** Open shared rooms for Home's shelf, read like the /network catalogue. */
export type LiveRooms =
  | { status: "unconfigured" }
  | { status: "error"; signedIn: boolean }
  | {
      status: "ok";
      signedIn: boolean;
      rooms: NetworkRoom[];
      /** People in each open public room now (empty if unavailable). */
      live: Record<string, number>;
    };

/**
 * The newest open rooms the reader may see: public ones for guests, and what
 * row-level security allows for a signed-in account. Never rejects, so the
 * streamed shelf shows a state instead of an error page. [format]: only
 * rooms of that format (the Music page's shelf).
 */
export async function liveRooms(
  limit = 12,
  format?: "video" | "music",
): Promise<LiveRooms> {
  const { client, user } = await currentAccount();
  if (!client) return { status: "unconfigured" };
  const signedIn = !!user;
  try {
    let query = client
      .from("rooms")
      .select("*")
      .is("closed_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (!user) query = query.eq("visibility", "public");
    if (format) query = query.eq("format", format);
    const [{ data, error }, inputs] = await Promise.all([
      query,
      recommendationInputs(client, false).catch(() => ({ live: {} })),
    ]);
    const parsed = networkRoomRecord.array().safeParse(data);
    if (error || !parsed.success) return { status: "error", signedIn };
    return { status: "ok", signedIn, rooms: parsed.data, live: inputs.live };
  } catch {
    return { status: "error", signedIn };
  }
}
