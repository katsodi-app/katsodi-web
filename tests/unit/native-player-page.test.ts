import { afterEach, describe, expect, it, vi } from "vitest";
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

/** The page's script in a stand-in page: one framed player (Drive, Rutube, OK, Kick) that the test speaks for. */
async function framedPage() {
  const html = await (await GET()).text();
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)![1];
  const listeners = new Set<(event: { data: unknown; source: unknown; origin: string }) => void>();
  const element = (): Record<string, unknown> => ({
    style: {},
    classList: { add() {}, toggle() {} },
    setAttribute() {},
    addEventListener() {},
    append() {},
    appendChild() {},
    replaceChildren() {},
    remove() {},
    canPlayType: () => "",
  });
  const window: Record<string, unknown> = {
    addEventListener: (name: string, listener: never) => name === "message" && listeners.add(listener),
    removeEventListener: (_: string, listener: never) => listeners.delete(listener),
  };
  const document = { getElementById: element, createElement: element, querySelector: () => null, head: element(), body: element() };
  new Function("window", "document", "location", "innerWidth", "innerHeight", script)(
    window, document, { origin: "https://katsodi.test", hostname: "katsodi.test" }, 640, 360,
  );
  const page = window.katsodi as Record<string, (...args: unknown[]) => unknown>;
  const asked: { op: string; value: number }[] = [];
  const source = { postMessage: (data: { katsodiCommand: { op: string; value: number } }) => asked.push(data.katsodiCommand) };
  return {
    page,
    asked,
    poll: () => JSON.parse(String(page.poll())),
    says: (katsodiFrame: object) =>
      [...listeners].forEach((listener) => listener({ data: { katsodiFrame }, source, origin: "https://ok.ru" })),
  };
}

describe("a framed player on the player page", () => {
  afterEach(() => vi.useRealTimers());

  it("says truthfully whether it has a speed, and reaches the video with it", async () => {
    vi.useFakeTimers();
    const { page, poll, says, asked } = await framedPage();
    page.load(1, "frame", "https://ok.ru/videoembed/8540390816", false);
    await vi.advanceTimersByTimeAsync(10);
    expect(poll()).toMatchObject({ ready: true, rate: false });
    // An app without the speed command (0.2.6): no speed, so the room's sync seeks instead.
    says({ video: true, playing: true, position: 5, duration: 600 });
    expect(poll()).toMatchObject({ rate: false, live: false });
    says({ video: true, playing: true, position: 5, duration: 600, rates: true, loaded: true });
    expect(poll()).toMatchObject({ rate: true, live: false });
    page.rate(1.1);
    expect(asked.at(-1)).toEqual({ op: "rate", value: 1.1 });
  });

  it("a live stream has no timeline: no speed and no seek", async () => {
    vi.useFakeTimers();
    const { page, poll, says, asked } = await framedPage();
    page.load(1, "frame", "https://player.kick.com/drb7h", false);
    await vi.advanceTimersByTimeAsync(10);
    says({ video: true, playing: true, position: 900, duration: 0, rates: true });
    expect(poll()).toMatchObject({ live: true, rate: false });
    asked.length = 0;
    page.seek(10);
    page.rate(1.1);
    expect(asked).toEqual([]);
  });

  it("a seek from before there was a video moves on with the room", async () => {
    vi.useFakeTimers();
    const { page, says, asked } = await framedPage();
    page.load(1, "frame", "https://ok.ru/videoembed/8540390816", false);
    await vi.advanceTimersByTimeAsync(10);
    page.seek(60);
    page.play();
    await vi.advanceTimersByTimeAsync(9000);
    says({ video: true, playing: false, position: 0, duration: 600 });
    expect(asked.find((x) => x.op === "seek")!.value).toBeCloseTo(69, 0);
  });

  it("presses a cover only once the player is there, and never an age question", async () => {
    vi.useFakeTimers();
    const { page, poll, says } = await framedPage();
    const during = async (seconds: number, frame: object) => {
      let presses = 0;
      for (let i = 0; i < seconds * 2; i++) {
        says(frame);
        await vi.advanceTimersByTimeAsync(500);
        if (poll().press) presses += 1;
      }
      return presses;
    };
    page.load(1, "frame", "https://rutube.ru/play/embed/966b7abe8b280c08225a31fb193d6abb", false);
    await vi.advanceTimersByTimeAsync(10);
    page.play();
    expect(await during(4, { video: false, loaded: false })).toBe(0);
    expect(await during(3, { video: false, loaded: true })).toBe(1);
    page.load(2, "frame", "https://rutube.ru/play/embed/fabde759e681624c6b87cabbd9c5f10e", false);
    await vi.advanceTimersByTimeAsync(10);
    page.play();
    expect(await during(20, { video: false, loaded: true, gate: true })).toBe(0);
  });
});
