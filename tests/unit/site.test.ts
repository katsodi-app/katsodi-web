import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  SITE_URL,
  breadcrumbs,
  crawlerBlockedPaths,
  pageMetadata,
  publicPaths,
  siteStructuredData,
} from "@/lib/site";

describe("search visibility", () => {
  it("gives a page its canonical address and full preview", () => {
    const meta = pageMetadata({ path: "/music", title: "Музыка" });
    expect(meta.alternates?.canonical).toBe("/music");
    expect(meta.openGraph).toMatchObject({ url: "/music", title: "Музыка" });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(meta.robots).toBeUndefined();
    expect(existsSync("public/og/katsodi.png")).toBe(true);
  });

  it("sets no canonical in the layout default and noindex on private pages", () => {
    expect(pageMetadata({ title: "Katsodi" }).alternates).toBeUndefined();
    const login = pageMetadata({ path: "/login", title: "Вход", index: false });
    expect(login.robots).toEqual({ index: false, follow: false });
    expect(login.alternates).toBeUndefined();
  });

  it("lists public pages only and never blocks a page that carries noindex", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain(SITE_URL);
    expect(urls).toContain(`${SITE_URL}/fandoms/anime-24`);
    for (const path of ["/login", "/settings", "/room/", "/profile/"])
      expect(urls.some((url) => url.startsWith(SITE_URL + path))).toBe(false);
    const rules = robots().rules;
    const disallow = (Array.isArray(rules) ? rules[0] : rules).disallow;
    expect(disallow).toEqual([...crawlerBlockedPaths]);
    for (const page of ["/login", "/settings", "/room/x", "/friends"])
      expect(crawlerBlockedPaths.some((p) => page.startsWith(p))).toBe(false);
    expect(publicPaths).not.toContain("/login");
  });

  it("describes the site and every app in structured data", () => {
    const graph = siteStructuredData()["@graph"];
    expect(graph.map((node) => node["@type"])).toEqual(
      expect.arrayContaining(["Organization", "WebSite", "WebApplication"]),
    );
    const systems = graph
      .filter((node) => node["@type"] === "SoftwareApplication")
      .map((node) => ("operatingSystem" in node ? node.operatingSystem : null));
    expect(systems).toEqual(["Windows", "Linux", "Android"]);
    const crumbs = breadcrumbs([{ name: "Музыка", path: "/music" }]);
    expect(crumbs.itemListElement.at(-1)).toMatchObject({
      position: 2,
      item: `${SITE_URL}/music`,
    });
  });

  it("publishes llms.txt with absolute links", () => {
    const text = readFileSync("public/llms.txt", "utf8");
    expect(text.startsWith("# Katsodi")).toBe(true);
    expect(text).toContain("https://katsodi.watch/overview");
  });
});
