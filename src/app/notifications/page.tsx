import type { Metadata } from "next";
import { NoticesPage } from "@/components/notices";
import { loadNotices } from "@/lib/server/events";
import { currentAccount } from "@/lib/supabase/server";
import { pageMetadata } from "@/lib/site";
export const metadata: Metadata = pageMetadata({
  path: "/notifications",
  title: "Уведомления · Katsodi",
  index: false,
});
export default async function Page() {
  const { user } = await currentAccount();
  const notices = user ? await loadNotices() : undefined;
  return (
    <NoticesPage
      items={notices?.ok ? notices.value.items : undefined}
      signedIn={!!user}
    />
  );
}
