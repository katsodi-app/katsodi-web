import { describe, expect, it } from "vitest";
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import config from "../../next.config";
import { GET } from "../../src/app/api/native/v1/player/route";

describe("native provider-only player page", () => {
  it("serves one nonce-gated script under a strict policy", async () => {
    const response = await GET();
    const html = await response.text();
    const csp = response.headers.get("content-security-policy") ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(response.headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    // The page holds no Katsodi data, so any https player may be framed
    // (the apps decide what they load); plain http never.
    expect(csp).toContain("frame-src https:;");
    expect(csp).toContain("media-src https:");
    expect(csp).not.toMatch(/frame-src[^;]*http:/);
    expect(csp).not.toContain("unsafe-inline");
    // Every script and style tag carries this response's nonce.
    const tags = html.match(/<(script|style)\b[^>]*>/g) ?? [];
    expect(tags.length).toBe(2);
    for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
    // A fresh nonce per response.
    const again = (await GET()).headers.get("content-security-policy");
    expect(again).not.toBe(csp);
  });

  it("keeps its own headers: the site-wide block skips exactly this path", async () => {
    // A header set in next.config.ts replaces the route's, so this page's
    // nonce policy only reaches the apps if the site-wide rule skips it.
    const rules = await config.headers!();
    const site = rules.find((rule) =>
      rule.headers.some((h) => h.key === "Content-Security-Policy" && h.value.includes("default-src 'self'")),
    )!;
    const matches = (path: string) => pathToRegexp(site.source, [], {}).test(path);
    expect(matches("/api/native/v1/player")).toBe(false);
    for (const path of ["/", "/home", "/api/native/v1/players", "/api/native/v1/player/x", "/api/native/v1/rooms", "/embed/stream"])
      expect(matches(path), path).toBe(true);
    for (const rule of rules)
      if (rule !== site)
        expect(
          pathToRegexp(rule.source, [], {}).test("/api/native/v1/player") &&
            rule.headers.some((h) => h.key === "Content-Security-Policy"),
          rule.source,
        ).toBe(false);
  });

  it("ships a script that parses, so every provider can load", async () => {
    // A broken script leaves window.katsodi undefined: nothing ever plays.
    const html = await (await GET()).text();
    const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)?.[1] ?? "";
    expect(script.length).toBeGreaterThan(1000);
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain("spotify");
    for (const kind of ["page", "stream"]) expect(script).toMatch(new RegExp(`\\b${kind}\\b`));
    // Found pages are sandboxed and cannot navigate the player page.
    expect(script).not.toContain("allow-top-navigation");
    expect(script).toContain("application/vnd.apple.mpegurl");
  });

  it("contains no Katsodi navigation, account or data access", async () => {
    const html = await (await GET()).text();
    expect(html).not.toMatch(/supabase|authorization|localStorage|document\.cookie|fetch\(/i);
    expect(html).not.toMatch(/\/api\/native\/v1\/(rooms|me|meta)/);
    expect(html).toContain("window.katsodi = Object.freeze(");
  });
});
