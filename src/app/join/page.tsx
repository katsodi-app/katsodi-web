import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { currentActor } from "@/lib/supabase/server";
import { guestEntryReady } from "@/lib/server/guest-entry";
import { JoinInvitation } from "@/components/network-rooms";
export const metadata: Metadata = pageMetadata({
  path: "/join",
  title: "Приглашение в комнату · Katsodi",
  index: false,
});
export default async function Page() {
  const { configured, user } = await currentActor();
  return (
    <JoinInvitation
      configured={configured}
      signedIn={!!user}
      guests={configured && !user && (await guestEntryReady())}
    />
  );
}
