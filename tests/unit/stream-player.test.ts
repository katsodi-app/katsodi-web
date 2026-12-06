import { describe, expect, it } from "vitest";
import config from "../../next.config";
import { GET as page } from "../../src/app/embed/stream/route";
import { GET as script } from "../../src/app/embed/stream/player.js/route";
import { GET as hls } from "../../src/app/embed/stream/hls.js/route";
import { STREAM_PAGE_CSP } from "../../src/lib/server/stream-player-page";
import { readPlayerResolution } from "../../src/lib/player";
import { syncSource } from "../../src/lib/playback";

describe("website stream page", () => {
  it("is a static page with external scripts only and no Katsodi data", async () => {
    const html = await (await page()).text();
    const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? [];
    expect(scripts).toEqual([
      '<script src="/embed/stream/hls.js"></script>',
      '<script src="/embed/stream/player.js"></script>',
    ]);
    expect(html).not.toMatch(/supabase|cookie|localStorage|\/api\//i);
    const code = await (await script()).text();
    expect(() => new Function(code)).not.toThrow();
    // Commands only from the embedding page; no key requests; no cookies.
    expect(code).toContain("event.source !== parent");
    expect(code).toContain("KEY_LOADING");
    expect(code).toContain("withCredentials = false");
    expect(code).toContain('url.protocol === "https:"');
    expect(code).not.toMatch(/document\.cookie|localStorage|eval\(/);
  });
  it("serves hls.js from this origin", async () => {
    const response = await hls();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("javascript");
    const code = await response.text();
    expect(code).toMatch(/^\/\*! hls\.js 1\.7\.4 \| Apache License 2\.0 /);
    expect(code).toContain("hlsKeyLoading");
  });
  it("has its own policy: any https stream host, framed only by Katsodi, nothing else", async () => {
    const rules = await config.headers!();
    const site = rules.find((rule) => rule.source.startsWith("/:path("))!;
    const stream = rules.find((rule) => rule.source === "/embed/stream/:path*")!;
    // Listed after the site-wide block, so its values win there.
    expect(rules.indexOf(stream)).toBeGreaterThan(rules.indexOf(site));
    const value = (key: string) => stream.headers.find((h) => h.key === key)?.value;
    expect(value("Content-Security-Policy")).toBe(STREAM_PAGE_CSP);
    expect(value("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(value("Referrer-Policy")).toBe("no-referrer");
    expect(STREAM_PAGE_CSP).toContain("frame-ancestors 'self'");
    expect(STREAM_PAGE_CSP).toContain("script-src 'self'");
    expect(STREAM_PAGE_CSP).not.toMatch(/unsafe-inline|unsafe-eval|http:/);
    // The site's own connect-src stays closed to arbitrary hosts.
    const siteCsp = site.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(siteCsp).not.toMatch(/connect-src[^;]*https:(;|\s|$)/);
  });
});

describe("stream resolutions", () => {
  it("accepts only an https HLS link as a stream player", () => {
    expect(
      readPlayerResolution({ kind: "stream", src: "https://cdn.example.org/v/master.m3u8", live: true }),
    ).toEqual({
      kind: "stream",
      src: "https://cdn.example.org/v/master.m3u8",
      provider: "cdn.example.org",
      live: true,
      sync: false,
    });
    for (const src of [
      "http://cdn.example.org/v/master.m3u8",
      "https://cdn.example.org/live/manifest.mpd",
      "https://cdn.example.org/page",
      "https://user:pw@cdn.example.org/v/master.m3u8",
      "https://127.0.0.1/v/master.m3u8",
    ])
      expect(readPlayerResolution({ kind: "stream", src }), src).toBeNull();
  });
  it("syncs a direct HLS link, not DASH or plain http", () => {
    expect(syncSource("https://cdn.example.org/v/master.m3u8")).toBe("stream");
    expect(syncSource("https://cdn.example.org/live/manifest.mpd")).toBeNull();
    expect(syncSource("http://cdn.example.org/v/master.m3u8")).toBeNull();
  });
});
