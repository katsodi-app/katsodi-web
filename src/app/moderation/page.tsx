import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { ModerationPage } from "@/components/community-pages";
import { myReports } from "@/lib/server/moderation";
import { currentAccount } from "@/lib/supabase/server";
export const metadata: Metadata = pageMetadata({
  path: "/moderation",
  title: "Модерация · Katsodi",
  index: false,
});
export default async function Page() {
  const { user } = await currentAccount();
  return (
    <ModerationPage
      signedIn={!!user}
      reports={user ? await myReports() : undefined}
    />
  );
}
