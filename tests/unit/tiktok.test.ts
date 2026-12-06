import { afterEach, describe, expect, it, vi } from "vitest";
import {
  inspectSource,
  tiktokEmbed,
  tiktokShortLink,
  tiktokVideoId,
} from "../../src/lib/providers";
import { knownPlayer, readPlayerResolution } from "../../src/lib/player";
import { syncSource } from "../../src/lib/playback";
import {
  adapterKind,
  tiktokFrameSrc,
  tiktokMessage,
  TIKTOK_STATE,
} from "../../src/lib/player-adapters";
import { detectMedia } from "../../src/lib/media-support";
import { knownOembed } from "../../src/lib/server/oembed-providers";
import {
  tiktokRedirect,
  tiktokShortPlayer,
  tiktokVideoPage,
} from "../../src/lib/server/tiktok-link";
import { GET } from "../../src/app/api/native/v1/player/route";

const id = "6718335390845095173";
const page = `https://www.tiktok.com/@scout2015/video/${id}`;
const player = `https://www.tiktok.com/player/v1/${id}?rel=0`;
const url = (input: string) => new URL(input);

describe("TikTok links", () => {
  it("reads the video id from pages, old embeds and the player", () => {
    for (const link of [
      page,
      `${page}?is_from_webapp=1&sender_device=pc`,
      `https://tiktok.com/@scout2015/video/${id}/`,
      `https://m.tiktok.com/@scout2015/video/${id}`,
      `https://www.tiktok.com/embed/v2/${id}`,
      `https://www.tiktok.com/embed/${id}`,
      `https://www.tiktok.com/player/v1/${id}?autoplay=1`,
      `https://m.tiktok.com/v/${id}.html`,
      `https://www.tiktok.com/@/video/${id}`,
    ])
      expect(tiktokVideoId(url(link)), link).toBe(id);
  });

  it("refuses other pages, other hosts and malformed ids", () => {
    for (const link of [
      "https://www.tiktok.com/@scout2015",
      "https://www.tiktok.com/music/original-sound-123456789012345678",
      `https://www.tiktok.com/@scout2015/photo/${id}`,
      "https://www.tiktok.com/@scout2015/video/123",
      `https://www.tiktok.com/@scout2015/video/${id}abc`,
      `https://www.tiktok.com.evil.example/@a/video/${id}`,
      `https://eviltiktok.com/@a/video/${id}`,
      `https://vm.tiktok.com/@a/video/${id}`,
    ])
      expect(tiktokVideoId(url(link)), link).toBeNull();
  });

  it("knows short share links by their exact hosts", () => {
    expect(tiktokShortLink(url("https://vm.tiktok.com/ZMhvqA1bC/"))).toBe(true);
    expect(tiktokShortLink(url("https://vt.tiktok.com/ZSabc123/"))).toBe(true);
    expect(tiktokShortLink(url("https://vm.tiktok.com/"))).toBe(false);
    expect(tiktokShortLink(url("https://vm.tiktok.com/a/b"))).toBe(false);
    expect(tiktokShortLink(url("https://www.tiktok.com/ZMhvqA1bC/"))).toBe(false);
  });

  it("embeds TikTok's official player", () => {
    expect(tiktokEmbed(url(page))).toBe(player);
    expect(tiktokEmbed(url("https://vm.tiktok.com/ZMhvqA1bC/"))).toBeNull();
    expect(inspectSource(page)?.provider).toMatchObject({
      id: "tiktok",
      name: "TikTok",
    });
    expect(inspectSource("https://vt.tiktok.com/ZSabc123/")?.provider.id).toBe(
      "tiktok",
    );
  });

  it("plays a video page directly and asks the server for a short link", () => {
    expect(knownPlayer(page)).toEqual({
      kind: "iframe",
      src: player,
      provider: "TikTok",
      sync: false,
    });
    expect(knownPlayer("https://vm.tiktok.com/ZMhvqA1bC/")).toEqual({
      kind: "discover",
      provider: "TikTok",
      sync: false,
    });
    expect(knownPlayer("https://www.tiktok.com/@scout2015")).toEqual({
      kind: "external",
      reason: "unsupported",
      sync: false,
    });
    // The server's answer for a short link is TikTok's player URL.
    expect(readPlayerResolution({ kind: "iframe", src: player })).toEqual({
      kind: "iframe",
      src: player,
      provider: "TikTok",
      sync: false,
    });
  });

  it("keeps TikTok rooms on the shared timeline", () => {
    expect(syncSource(page)).toBe("tiktok");
    expect(syncSource("https://vm.tiktok.com/ZMhvqA1bC/")).toBe("tiktok");
    expect(syncSource("https://www.tiktok.com/@scout2015")).toBeNull();
    expect(adapterKind(player)).toBe("tiktok");
    expect(adapterKind(`https://tiktok.com/player/v1/${id}`)).toBeNull();
    expect(adapterKind(`https://www.tiktok.com/embed/v2/${id}`)).toBeNull();
    expect(adapterKind(`http://www.tiktok.com/player/v1/${id}`)).toBeNull();
  });

  it("reports honest support for every client", () => {
    const ready = detectMedia(page);
    expect(ready).toMatchObject({
      status: "ready",
      provider: "tiktok",
      providerName: "TikTok",
      mediaType: "video",
      embed: { kind: "iframe", src: player },
      limitations: [],
    });
    for (const client of ["web", "desktop", "android"] as const)
      expect(ready.support[client]).toEqual({
        embed: true,
        playPause: true,
        seek: true,
        sync: true,
      });
    expect(detectMedia("https://vm.tiktok.com/ZMhvqA1bC/")).toMatchObject({
      status: "lookup",
      provider: "tiktok",
      limitations: ["lookupNeeded"],
    });
    expect(detectMedia("https://www.tiktok.com/@scout2015").status).toBe(
      "unsupported",
    );
  });

  it("asks TikTok's oEmbed for video page links only", () => {
    expect(knownOembed(page)).toMatchObject({
      request: `https://www.tiktok.com/oembed?url=${encodeURIComponent(page)}&format=json`,
      provider: { name: "TikTok", players: ["www.tiktok.com"] },
    });
    expect(knownOembed("https://vm.tiktok.com/ZMhvqA1bC/")).toBeNull();
  });
});

describe("TikTok player frame", () => {
  it("starts the player (so its API answers) with the room's controls", () => {
    const host = new URL(tiktokFrameSrc(player, true));
    expect(host.origin + host.pathname).toBe(
      `https://www.tiktok.com/player/v1/${id}`,
    );
    expect(Object.fromEntries(host.searchParams)).toEqual({
      rel: "0",
      autoplay: "1",
      controls: "1",
      music_info: "0",
      description: "0",
    });
    expect(new URL(tiktokFrameSrc(player, false)).searchParams.get("controls")).toBe(
      "0",
    );
  });
});

describe("TikTok player messages", () => {
  const fresh = () => ({
    ready: false,
    playing: false,
    time: 0,
    duration: 0,
    at: 0,
  });
  const msg = (type: string, value?: unknown) => ({
    type,
    value,
    "x-tiktok-player": true,
  });

  it("ignores anything that is not TikTok's player protocol", () => {
    const state = fresh();
    expect(tiktokMessage(state, "[tea-sdk]ready", 0)).toBeNull();
    expect(tiktokMessage(state, { type: "onPlayerReady" }, 0)).toBeNull();
    expect(tiktokMessage(state, null, 0)).toBeNull();
    expect(tiktokMessage(state, msg("onImageChange", 1), 0)).toBeNull();
    expect(state.ready).toBe(false);
  });

  it("follows ready, play, pause and end", () => {
    const state = fresh();
    expect(tiktokMessage(state, msg("onPlayerReady"), 0)).toBe("ready");
    expect(state.ready).toBe(true);
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.BUFFERING), 0)).toBeNull();
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PLAYING), 0)).toBe("play");
    expect(state.playing).toBe(true);
    // A repeated state is no new event.
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PLAYING), 10)).toBeNull();
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PAUSED), 20)).toBe("pause");
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PAUSED), 30)).toBeNull();
    expect(tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.ENDED), 40)).toBe("ended");
    expect(state.playing).toBe(false);
  });

  it("tracks the time and tells seeks from playback", () => {
    const state = fresh();
    tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PLAYING), 0);
    expect(
      tiktokMessage(state, msg("onCurrentTime", { currentTime: 0.5, duration: 30 }), 500),
    ).toBeNull();
    expect(state).toMatchObject({ time: 0.5, duration: 30 });
    // Half a second later, about half a second further on: playback.
    expect(
      tiktokMessage(state, msg("onCurrentTime", { currentTime: 1, duration: 30 }), 1000),
    ).toBeNull();
    // A jump of ten seconds: a seek.
    expect(
      tiktokMessage(state, msg("onCurrentTime", { currentTime: 11, duration: 30 }), 1500),
    ).toBe("seek");
    // A loop back to the start at the end is no seek.
    state.time = 29.6;
    state.at = 2000;
    expect(
      tiktokMessage(state, msg("onCurrentTime", { currentTime: 0.1, duration: 30 }), 2500),
    ).toBeNull();
    // Paused: a new time is a seek.
    tiktokMessage(state, msg("onStateChange", TIKTOK_STATE.PAUSED), 3000);
    expect(
      tiktokMessage(state, msg("onCurrentTime", { currentTime: 20, duration: 30 }), 3500),
    ).toBe("seek");
    expect(tiktokMessage(state, msg("onCurrentTime", { currentTime: -1 }), 4000)).toBeNull();
    expect(tiktokMessage(state, msg("onCurrentTime", "x"), 4000)).toBeNull();
  });

  it("reports TikTok's errors except a refused autoplay", () => {
    const state = fresh();
    expect(
      tiktokMessage(
        state,
        msg("onPlayerError", { errorCode: 3001, errorType: "PLAYBACK_ERROR" }),
        0,
      ),
    ).toBe("error");
    expect(
      tiktokMessage(
        state,
        msg("onPlayerError", { errorCode: 1002, errorType: "VIDEO_EMBED_BANNED" }),
        0,
      ),
    ).toBe("error");
    expect(
      tiktokMessage(
        state,
        msg("onPlayerError", { errorCode: 3002, errorType: "AUTOPLAY_ERROR" }),
        0,
      ),
    ).toBeNull();
    // The deprecated onError arrives alongside onPlayerError: counted once.
    expect(tiktokMessage(state, msg("onError", 1), 0)).toBeNull();
  });
});

describe("TikTok short links on the server", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows redirects only within TikTok", () => {
    expect(tiktokRedirect(page, "https://vm.tiktok.com/ZMhvqA1bC/")?.href).toBe(page);
    expect(tiktokRedirect("/ZMother1/", "https://vm.tiktok.com/ZMhvqA1bC/")?.href).toBe(
      "https://vm.tiktok.com/ZMother1/",
    );
    expect(tiktokRedirect("https://evil.example/", "https://vm.tiktok.com/x")).toBeNull();
    expect(tiktokRedirect("http://www.tiktok.com/", "https://vm.tiktok.com/x")).toBeNull();
    expect(
      tiktokRedirect("https://user:pass@www.tiktok.com/", "https://vm.tiktok.com/x"),
    ).toBeNull();
  });

  it("reads the redirect, never the page behind it", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: `${page}?_r=1&u_code=abc` },
        }),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(tiktokShortPlayer("https://vm.tiktok.com/ZMtest001/")).resolves.toEqual({
      kind: "iframe",
      src: player,
      provider: "TikTok",
      sync: false,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]).toMatchObject([
      "https://vm.tiktok.com/ZMtest001/",
      { redirect: "manual", credentials: "omit" },
    ]);
    // Cached: the same link is not asked again.
    await tiktokVideoPage("https://vm.tiktok.com/ZMtest001/");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up on a redirect away from TikTok or to its home page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (input: string) =>
          new Response(null, {
            status: 302,
            headers: {
              location: input.includes("ZMtest002")
                ? "https://evil.example/@a/video/" + id
                : "https://www.tiktok.com/?_r=1",
            },
          }),
      ),
    );
    await expect(tiktokShortPlayer("https://vm.tiktok.com/ZMtest002/")).resolves.toEqual({
      kind: "external",
      reason: "unavailable",
      sync: false,
    });
    await expect(tiktokShortPlayer("https://vt.tiktok.com/ZMtest003/")).resolves.toEqual({
      kind: "external",
      reason: "unavailable",
      sync: false,
    });
  });

  it("names a video page without asking anyone", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(tiktokVideoPage(`https://www.tiktok.com/embed/v2/${id}`)).resolves.toBe(
      `https://www.tiktok.com/@/video/${id}`,
    );
    await expect(tiktokVideoPage(`${page}?lang=en`)).resolves.toBe(page);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("TikTok in the apps' player page", () => {
  it("offers the tiktok kind for TikTok's player only", async () => {
    const html = await (await GET()).text();
    expect(html).toContain("async function tiktok(url, controls, mine)");
    expect(html).toContain('url.hostname !== "www.tiktok.com"');
    expect(html).toContain('"x-tiktok-player": true');
    expect(html).toMatch(/const kinds = \{[^}]*\btiktok\b[^}]*\}/);
    // VIDEO_EMBED_BANNED is the "owner does not allow embedding" error.
    expect(html).toContain('value.errorCode === 1002 ? "embed_blocked"');
  });
});
