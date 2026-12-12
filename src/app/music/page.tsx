import { pageMetadata } from "@/lib/site";
import type { Metadata } from "next";
import { Suspense } from "react";
import { MusicLibrary } from "@/components/music-library";
import {
  HomeLiveRooms,
  HomeLiveRoomsLoading,
} from "@/components/home-live-rooms";
import { liveRooms } from "@/lib/server/live-rooms";
import { musicLibraryData } from "@/lib/server/music-discovery";
import { musicLibraryView } from "@/lib/music-library-view";

export const metadata: Metadata = pageMetadata({
  path: "/music",
  title: "Музыка Katsodi — чарт и совместное прослушивание",
  description:
    "Мировой чарт из 150 треков с поиском. Слушайте музыку вместе с друзьями в комнатах Katsodi: Spotify, YouTube, SoundCloud.",
});

export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; collection?: string }>;
}) {
  const params = await searchParams;
  // Open music rooms first, then the collections.
  return (
    <>
      <Suspense fallback={<HomeLiveRoomsLoading music />}>
        <HomeLiveRooms data={liveRooms(24, "music")} music />
      </Suspense>
      <MusicLibrary
        key={`${params.collection || ""}:${params.q || ""}`}
        {...musicLibraryView(await musicLibraryData())}
        initialQuery={params.q?.slice(0, 200)}
        initialCollection={params.collection}
      />
    </>
  );
}
