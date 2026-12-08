import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { currentAccount } from "@/lib/supabase/server";
import { JoinInvitation } from "@/components/network-rooms";
export const metadata: Metadata = pageMetadata({
  path: "/join",
  title: "Приглашение в комнату · Katsodi",
  index: false,
});
export default async function Page() {
  const { configured, user } = await currentAccount();
  return <JoinInvitation configured={configured} signedIn={!!user} />;
}
