import type { MetadataRoute } from "next";
import { SITE_URL, crawlerBlockedPaths } from "@/lib/site";

/** Crawl rules: pages open to every crawler; private pages carry noindex. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...crawlerBlockedPaths] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
