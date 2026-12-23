import type { Metadata } from "next";
import { RoomScreen } from "@/components/room-screen";
import { roomSnapshot } from "@/lib/server/network-data";
import { guestEntryReady } from "@/lib/server/guest-entry";
import { admitsGuests } from "@/lib/guests";
import { uuid } from "@/lib/server/contracts";
import { SharedRoom } from "@/components/network-rooms";
import { supabaseConfig } from "@/lib/supabase/config";
import { pageMetadata } from "@/lib/site";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  // Rooms are personal and short-lived: never indexed, and the shared
  // preview does not reveal the room's title.
  return pageMetadata({
    path: `/room/${encodeURIComponent((await params).roomId)}`,
    title: "Комната · Katsodi",
    index: false,
  });
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ import?: string }>;
}) {
  const { roomId } = await params;
  if (uuid.safeParse(roomId).success && supabaseConfig()) {
    const snapshot = await roomSnapshot(roomId);
    if (snapshot)
      return (
        <SharedRoom
          initial={snapshot}
          guestEntry={
            !snapshot.userId &&
            admitsGuests(snapshot.room) &&
            (await guestEntryReady(roomId))
          }
          creationImportFailed={(await searchParams).import === "failed"}
        />
      );
    // A UUID can also be an existing local draft. RLS-protected server data is
    // never sent to this fallback; its badge and content stay explicitly local.
  }
  return <RoomScreen id={roomId} />;
}
