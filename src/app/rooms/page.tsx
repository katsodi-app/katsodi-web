import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { RoomList } from "@/components/room-list";
export const metadata: Metadata = pageMetadata({
  path: "/rooms",
  title: "Комнаты Katsodi — смотреть видео и слушать вместе",
  description:
    "Комнаты для совместного просмотра видео и музыки: общий плеер, чат и голос. YouTube, Vimeo, Twitch и другие сервисы.",
});
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ format?: string }>;
}) {
  const { format } = await searchParams;
  return <RoomList initialFormat={format} />;
}
