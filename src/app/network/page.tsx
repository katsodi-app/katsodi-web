import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { currentAccount } from "@/lib/supabase/server";
import { networkRoomRecord, type NetworkRoom } from "@/lib/server/network-data";
import { NetworkCatalog } from "@/components/network-rooms";
import {
  recommendationInputs,
  type RecommendationInputs,
} from "@/lib/server/recommendations";
export const metadata: Metadata = pageMetadata({
  path: "/network",
  title: "Общие комнаты Katsodi — присоединяйтесь к людям",
  description:
    "Публичные комнаты Katsodi: смотрите кино, аниме и сериалы или слушайте музыку вместе с людьми. Общий плеер, чат и голос.",
});
export default async function Page() {
  const { client, user, configured } = await currentAccount();
  if (!client)
    return <NetworkCatalog rooms={[]} configured={false} signedIn={false} />;
  let rooms: NetworkRoom[] = [];
  let failed = false;
  // Fetched alongside the rooms; ranked in the browser, which knows the
  // reader's language and the katsodi_taste cookie.
  const inputs: Promise<RecommendationInputs> = recommendationInputs(
    client,
    !!user,
  ).catch(() => ({ account: null, live: {} }));
  try {
    let query = client
      .from("rooms")
      .select("*")
      .is("closed_at", null)
      .order("created_at", { ascending: false })
      .limit(50);
    if (!user) query = query.eq("visibility", "public");
    const { data, error } = await query;
    const parsed = networkRoomRecord.array().safeParse(data);
    rooms = parsed.success ? parsed.data : [];
    failed = !!error || !parsed.success;
  } catch {
    failed = true;
  }
  return (
    <NetworkCatalog
      rooms={rooms}
      configured={configured}
      signedIn={!!user}
      userId={user?.id ?? null}
      recommendations={await inputs}
      error={failed}
    />
  );
}
