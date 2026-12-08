import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { FandomScreen } from "@/components/fandom-screen";
import { communityFandoms } from "@/lib/server/community-fandoms";
export const metadata: Metadata = pageMetadata({
  path: "/fandoms",
  title: "Фандомы Katsodi — аниме, кино, игры, музыка, спорт",
  description:
    "Фандомы Katsodi: аниме, кино, сериалы, игры, музыка и спорт. Находите комнаты по интересам и людей с теми же вкусами.",
});
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const { q, category } = await searchParams;
  return (
    <FandomScreen
      key={`${q || ""}-${category || ""}`}
      initialQuery={q || ""}
      initialCategory={category}
      community={await communityFandoms()}
    />
  );
}
