import type { MetadataRoute } from "next";
import { SITE_URL, publicPaths } from "@/lib/site";
import { fandoms } from "@/lib/fandoms";
import { musicTracks } from "@/lib/music";

/**
 * The public pages, the catalogue fandoms and the chart tracks. Rooms,
 * profiles and account pages are private and never listed. No lastModified:
 * the pages carry live data, and a made-up date would mislead crawlers.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const url = (path: string) => `${SITE_URL}${path === "/" ? "" : path}`;
  return [
    ...publicPaths.map((path) => ({
      url: url(path),
      priority: path === "/" ? 1 : path === "/overview" ? 0.9 : 0.7,
    })),
    ...fandoms.map((f) => ({ url: url(`/fandoms/${f.id}`), priority: 0.5 })),
    ...musicTracks.map((t) => ({
      url: url(`/music/${t.slug}`),
      priority: 0.4,
    })),
  ];
}
