import type { Metadata } from "next";
import { appDownloads, publicLinks } from "./public-links";

/** The public address: canonical links, the sitemap and shared previews. */
export const SITE_URL = "https://katsodi.watch";
export const SITE_NAME = "Katsodi";
export const SITE_TITLE = "Katsodi — смотреть и слушать вместе с друзьями";
export const SITE_DESCRIPTION =
  "Смотрите видео и слушайте музыку вместе с друзьями: общие комнаты, чат и голос. Watch and listen together. Открытый код.";

/** The social preview card (public/og/katsodi.png). */
export const SHARE_IMAGE = {
  url: "/og/katsodi.png",
  width: 1200,
  height: 630,
  alt: "Katsodi — watch, listen and spend time together",
} as const;

type PageMetadata = {
  /**
   * The route's own path, which becomes its canonical address on indexable
   * pages. Only the root layout leaves it out: a canonical there would apply
   * to every page.
   */
  path?: string;
  title: string;
  description?: string;
  /** Account, sign-in and room pages: kept out of search results. */
  index?: boolean;
};

/**
 * One route's metadata. Next merges metadata shallowly, so every page sets the
 * whole Open Graph and Twitter object here rather than inheriting part of it.
 */
export function pageMetadata({
  path,
  title,
  description = SITE_DESCRIPTION,
  index = true,
}: PageMetadata): Metadata {
  return {
    title,
    description,
    // A canonical on a noindex page would point search engines at an address
    // the same page asks them to skip.
    ...(path && index ? { alternates: { canonical: path } } : {}),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      ...(path ? { url: path } : {}),
      title,
      description,
      locale: "ru_RU",
      alternateLocale: ["en_US", "pl_PL"],
      images: [SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [SHARE_IMAGE.url],
    },
    ...(index ? {} : { robots: { index: false, follow: false } }),
  };
}

/** Public, indexable pages, in the order the sitemap lists them. */
export const publicPaths = [
  "/",
  "/overview",
  "/home",
  "/rooms",
  "/network",
  "/fandoms",
  "/music",
  "/about",
  "/contact",
  "/guidelines",
  "/terms",
  "/privacy",
  "/cookies",
  "/copyright",
  "/credits",
] as const;

/**
 * Paths robots.txt closes to crawlers: endpoints and embeds, not pages. Account,
 * sign-in and room pages stay crawlable so search engines can read their
 * noindex tag; a blocked page could still be listed by its address alone.
 */
export const crawlerBlockedPaths = [
  "/api/",
  "/auth/",
  "/embed/",
  "/invite/",
  "/admin",
] as const;

const organization = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/icons/apple-touch-icon.png`,
  email: publicLinks.email,
  sameAs: [
    "https://github.com/katsodi-app",
    publicLinks.discord,
    publicLinks.telegram,
  ],
};

const app = (
  name: string,
  operatingSystem: string,
  downloadUrl: string,
  extra: Record<string, unknown> = {},
) => ({
  "@type": "SoftwareApplication",
  name,
  operatingSystem,
  applicationCategory: "MultimediaApplication",
  downloadUrl,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  publisher: { "@id": `${SITE_URL}/#organization` },
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  ...extra,
});

/** Structured data for the home page: the site, its publisher and its apps. */
export function siteStructuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        inLanguage: ["ru", "en", "pl"],
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      app("Katsodi", "Web", SITE_URL, {
        "@type": "WebApplication",
        url: SITE_URL,
        browserRequirements: "Requires JavaScript",
      }),
      app("Katsodi", "Windows", appDownloads.windows),
      app("Katsodi", "Linux", appDownloads.linux),
      app("Katsodi", "Android", appDownloads.android),
    ],
  };
}

/** A BreadcrumbList from the home page to `path`. */
export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: SITE_NAME, path: "/" }, ...items].map(
      (item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: `${SITE_URL}${item.path === "/" ? "" : item.path}`,
      }),
    ),
  };
}
