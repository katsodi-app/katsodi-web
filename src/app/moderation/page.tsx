import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { ModerationPage } from "@/components/community-pages";
export const metadata: Metadata = pageMetadata({
  path: "/moderation",
  title: "Модерация · Katsodi",
  index: false,
});
export default function Page() {
  return <ModerationPage />;
}
