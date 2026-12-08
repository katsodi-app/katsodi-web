import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fandoms } from "@/lib/fandoms";
import { FandomDetail } from "@/components/community-pages";
import { publicFandomRooms } from "@/lib/server/fandom-rooms";
import { communityFandom } from "@/lib/server/community-fandoms";
import { breadcrumbs, pageMetadata } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";

/** The fandom's display name: catalogue first, then an approved request. */
async function fandomName(slug: string) {
  const catalogue = fandoms.find((f) => f.id === slug);
  if (catalogue) return catalogue.name;
  return (await communityFandom(slug))?.name ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const name = await fandomName(slug);
  if (!name) return {};
  return pageMetadata({
    path: `/fandoms/${slug}`,
    title: `${name} — комнаты фандома · Katsodi`,
    description: `Фандом «${name}» в Katsodi: комнаты, где вместе смотрят, слушают и обсуждают. Присоединяйтесь или создайте свою.`,
  });
}
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Catalogue fandoms, or community fandoms approved from requests.
  const community = fandoms.some((f) => f.id === slug)
    ? null
    : await communityFandom(slug);
  if (!community && !fandoms.some((f) => f.id === slug)) notFound();
  const name = community?.name ?? fandoms.find((f) => f.id === slug)?.name;
  return (
    <>
      <StructuredData
        data={breadcrumbs([
          { name: "Фандомы", path: "/fandoms" },
          { name: name ?? slug, path: `/fandoms/${slug}` },
        ])}
      />
      <FandomDetail
        id={slug}
        community={community}
        roomsResult={await publicFandomRooms(slug)}
      />
    </>
  );
}
