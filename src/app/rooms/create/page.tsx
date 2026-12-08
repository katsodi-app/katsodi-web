import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { CreateRoom } from "@/components/create-room";
export const metadata: Metadata = pageMetadata({
  path: "/rooms/create",
  title: "Новая комната · Katsodi",
  index: false,
});
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ fandom?: string; format?: string }>;
}) {
  const { fandom, format } = await searchParams;
  return (
    <CreateRoom
      initialFandom={fandom}
      initialFormat={format === "music" ? "music" : "video"}
    />
  );
}
