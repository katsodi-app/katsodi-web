import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { RoomList } from "@/components/room-list";
import { liveRooms } from "@/lib/server/live-rooms";

export const metadata: Metadata = pageMetadata({
  path: "/home",
  title: "Главная Katsodi: живые комнаты, музыка и фандомы",
  description:
    "Комнаты, где прямо сейчас смотрят и слушают вместе, свежая музыка и фандомы. Заходите к друзьям или создайте свою.",
});
export default function Page() {
  // Not awaited: Home renders at once and the shared rooms stream into
  // their shelf (a Suspense boundary in RoomList) when the query returns.
  return <RoomList home live={liveRooms()} />;
}
