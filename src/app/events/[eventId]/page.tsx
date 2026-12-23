import type { Metadata } from "next";
import { EventPage } from "@/components/events";
import { loadEvent } from "@/lib/server/events";
import { currentAccount } from "@/lib/supabase/server";
import { pageMetadata } from "@/lib/site";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<Metadata> {
  // The link is the key to an event by link: its name is not told ahead.
  return pageMetadata({
    path: `/events/${encodeURIComponent((await params).eventId)}`,
    title: "Вечер · Katsodi",
    index: false,
  });
}
export default async function Page({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const [{ user }, event] = await Promise.all([
    currentAccount(),
    loadEvent(eventId),
  ]);
  return <EventPage event={event} signedIn={!!user} />;
}
