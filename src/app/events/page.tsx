import type { Metadata } from "next";
import { EventsPage } from "@/components/events";
import { loadEvents } from "@/lib/server/events";
import { currentAccount } from "@/lib/supabase/server";
import { pageMetadata } from "@/lib/site";
export const metadata: Metadata = pageMetadata({
  path: "/events",
  title: "Вечера · Katsodi",
  index: false,
});
export default async function Page() {
  const [{ user }, list] = await Promise.all([currentAccount(), loadEvents()]);
  return <EventsPage events={list?.events} signedIn={!!user} />;
}
