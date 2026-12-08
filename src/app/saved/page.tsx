import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { RoomList } from "@/components/room-list";
export const metadata: Metadata = pageMetadata({
  path: "/saved",
  title: "Сохранённое · Katsodi",
  index: false,
});
export default function Page() {
  return <RoomList saved />;
}
