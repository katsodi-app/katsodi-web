import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MusicTrackPage } from "@/components/music-pages";
import { musicTracks } from "@/lib/music";
import { currentMusicTrack } from "@/lib/server/music-discovery";
import { breadcrumbs, pageMetadata } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";

// Weekly chart additions and the verified bundled archive remain addressable.
// Unknown slugs still return a real 404.
export const dynamic = "force-dynamic";
export const dynamicParams = true;
export function generateStaticParams() {
  return musicTracks.map((track) => ({ slug: track.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const slug = (await params).slug;
  const track = (await currentMusicTrack(slug))?.track;
  if (!track) return {};
  const artists = track.artists.join(", ");
  return pageMetadata({
    path: `/music/${slug}`,
    title: `${track.title} — ${artists} · Katsodi`,
    description: `«${track.title}» — ${artists}: место в чарте, ссылки и плеер. Слушайте трек вместе с друзьями в Katsodi.`,
  });
}

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const slug = (await params).slug;
  const data = await currentMusicTrack(slug);
  if (!data) notFound();
  return (
    <>
      <StructuredData
        data={breadcrumbs([
          { name: "Музыка", path: "/music" },
          { name: data.track.title, path: `/music/${slug}` },
        ])}
      />
      <MusicTrackPage {...data} />
    </>
  );
}
