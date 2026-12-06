import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  roomSource: vi.fn(),
  resolvePlayer: vi.fn(),
  mediaDetails: vi.fn(),
  scanSource: vi.fn(),
}));
vi.mock("../../src/lib/server/room-player", () => ({
  roomSource: mocks.roomSource,
}));
vi.mock("../../src/lib/server/player-resolver", () => ({
  resolvePlayer: mocks.resolvePlayer,
}));
vi.mock("../../src/lib/server/media-details", () => ({
  mediaDetails: mocks.mediaDetails,
}));
vi.mock("../../src/lib/supabase/actor", () => ({
  parseBearer: (header: string | null) =>
    header?.startsWith("Bearer ")
      ? { status: "ok", token: header.slice(7) }
      : header
        ? { status: "malformed" }
        : { status: "missing" },
  runWithBearer: (_token: string, run: () => unknown) => run(),
}));

import { canQueue, detectMedia } from "@/lib/media-support";
import { resolveMedia } from "@/lib/server/media-resolve";
import { previewMedia } from "@/lib/server/media-actions";
import { POST as resolveRoute } from "../../src/app/api/native/v1/rooms/[roomId]/resolve/route";

const roomId = "20000000-0000-4000-8000-000000000001";
const params = { params: Promise.resolve({ roomId }) };
const post = (body: unknown, auth: string | null = "Bearer token") =>
  new Request(`http://localhost/api/native/v1/rooms/${roomId}/resolve`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: auth } : {}),
    },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.mediaDetails.mockResolvedValue(null);
});

describe("provider recognition", () => {
  it("recognises YouTube videos, lives and playlists by exact host", () => {
    const video = detectMedia("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(video).toMatchObject({
      status: "ready",
      provider: "youtube",
      mediaType: "video",
      embed: {
        kind: "iframe",
        src: "https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0",
      },
    });
    expect(detectMedia("https://youtu.be/dQw4w9WgXcQ").provider).toBe("youtube");
    expect(detectMedia("https://www.youtube.com/live/dQw4w9WgXcQ").mediaType).toBe("live");
    const list = detectMedia(
      "https://www.youtube.com/playlist?list=PLBCF2DAC6FFB574DE",
    );
    expect(list.mediaType).toBe("playlist");
    expect(list.embed?.src).toContain("/embed/videoseries?list=");
  });
  it("does not trust a provider name inside another host", () => {
    for (const fake of [
      "https://youtube.com.evil.example.org/watch?v=dQw4w9WgXcQ",
      "https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ",
      "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
      "https://player.vimeo.com.attacker.net/video/1",
    ]) {
      const media = detectMedia(fake);
      expect(media.provider).toBe("external");
      expect(media.status).toBe("unverified");
      expect(media.embed).toBeNull();
    }
  });
  it("names the media type of each supported provider", () => {
    expect(detectMedia("https://vimeo.com/76979871")).toMatchObject({ provider: "vimeo", status: "lookup", mediaType: "video" });
    expect(detectMedia("https://soundcloud.com/artist/track-name")).toMatchObject({ provider: "soundcloud", mediaType: "track" });
    expect(detectMedia("https://soundcloud.com/artist/sets/a-set")).toMatchObject({ mediaType: "playlist" });
    expect(detectMedia("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")).toMatchObject({ provider: "spotify", mediaType: "track", status: "ready" });
    expect(detectMedia("https://open.spotify.com/album/4uLU6hMCjMI75M1A2tKUQC").mediaType).toBe("album");
    expect(detectMedia("https://www.twitch.tv/somechannel")).toMatchObject({ provider: "twitch", mediaType: "live" });
    expect(detectMedia("https://www.twitch.tv/videos/123456")).toMatchObject({ mediaType: "video" });
    expect(detectMedia("https://clips.twitch.tv/SomeClipName")).toMatchObject({ mediaType: "clip" });
    expect(detectMedia("https://kick.com/somechannel")).toMatchObject({ provider: "kick", mediaType: "live" });
    expect(detectMedia(`https://rutube.ru/video/${"a".repeat(32)}/`)).toMatchObject({ provider: "rutube", mediaType: "video" });
    expect(detectMedia("https://ok.ru/video/123456789")).toMatchObject({ provider: "ok", mediaType: "video" });
    expect(detectMedia(`https://drive.google.com/file/d/${"A".repeat(30)}/view`)).toMatchObject({ provider: "googledrive", mediaType: "file" });
    expect(detectMedia("https://vk.com/video-123_456")).toMatchObject({ provider: "vk", status: "lookup" });
    expect(detectMedia("https://cdn.example.org/clip.mp4")).toMatchObject({ provider: "file", status: "ready", embed: { kind: "video" } });
  });
  it("accepts a pasted official embed code", () => {
    const media = detectMedia(
      '<iframe src="https://vk.com/video_ext.php?oid=-1&amp;id=2&amp;hash=abcdef0123456789" allowfullscreen></iframe>',
    );
    expect(media.status).toBe("ready");
    expect(media.embed?.src).toContain("js_api=1");
  });
});

describe("URL validation", () => {
  it("rejects unsafe schemes, credentials, IPs, local names and odd ports", () => {
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ",
      "https://127.0.0.1/video.mp4",
      "https://[::1]/video.mp4",
      "https://router.local/watch",
      "https://youtube.com:8443/watch?v=dQw4w9WgXcQ",
      "https://localhost/watch",
      "not a link",
      "",
      `https://youtube.com/${"a".repeat(2100)}`,
    ]) {
      const media = detectMedia(bad);
      expect(media.status, bad).toBe("invalid");
      expect(media.embed).toBeNull();
      expect(canQueue(media.status)).toBe(false);
    }
  });
  it("normalises the link", () => {
    expect(detectMedia("  https://YouTu.be/dQw4w9WgXcQ  ").url).toBe(
      "https://youtu.be/dQw4w9WgXcQ",
    );
  });
});

describe("capability reporting", () => {
  it("claims a shared timeline only where every client implements it", () => {
    const yt = detectMedia("https://youtu.be/dQw4w9WgXcQ");
    for (const client of ["web", "desktop", "android"] as const)
      expect(yt.support[client]).toEqual({ embed: true, playPause: true, seek: true, sync: true });
    const twitch = detectMedia("https://www.twitch.tv/somechannel");
    expect(twitch.support.web.sync).toBe(false);
    expect(twitch.support.desktop).toMatchObject({ sync: true, playPause: true, seek: false });
    expect(twitch.limitations).toContain("livePauseOnly");
    const album = detectMedia("https://open.spotify.com/album/4uLU6hMCjMI75M1A2tKUQC");
    expect(Object.values(album.support).every((s) => s.embed && !s.sync)).toBe(true);
    const file = detectMedia("https://cdn.example.org/clip.webm");
    expect(file.support.web).toMatchObject({ embed: true, sync: false });
    expect(file.support.desktop.embed).toBe(false);
    expect(file.support.android.embed).toBe(false);
  });
  it("keeps subscription services in the desktop companion view only", () => {
    const netflix = detectMedia("https://www.netflix.com/watch/80100172");
    expect(netflix).toMatchObject({ status: "companion", provider: "netflix", embed: null });
    expect(netflix.support.desktop.companion).toBe(true);
    expect(netflix.support.web.embed || netflix.support.web.sync).toBe(false);
    expect(netflix.support.android.embed || netflix.support.android.sync).toBe(false);
  });
});

describe("unsupported and blocked providers", () => {
  it("reports Dailymotion as blocked without an iframe", () => {
    const media = detectMedia("https://www.dailymotion.com/video/x8abcd");
    expect(media).toMatchObject({ status: "blocked", embed: null });
    expect(canQueue(media.status)).toBe(false);
  });
  it("reports provider pages that are not a playable item", () => {
    for (const page of [
      "https://www.youtube.com/feed/trending",
      "https://www.twitch.tv/directory",
      "https://vk.com/feed",
      "https://open.spotify.com/user/someone",
      "https://kick.com/browse",
    ]) {
      const media = detectMedia(page);
      expect(media.status, page).toBe("unsupported");
      expect(media.embed).toBeNull();
    }
  });
  it("never invents an iframe for an unknown site", () => {
    const media = detectMedia("https://films.example-cinema.net/watch/1");
    expect(media).toMatchObject({ status: "unverified", embed: null });
    expect(Object.values(media.support).some((s) => s.embed)).toBe(false);
  });
});

describe("server resolution", () => {
  const lookups = () => ({
    player: mocks.resolvePlayer,
    details: mocks.mediaDetails,
    scan: mocks.scanSource,
  });
  it("returns the official player from the provider lookup", async () => {
    mocks.resolvePlayer.mockResolvedValue({
      kind: "iframe",
      src: "https://player.vimeo.com/video/76979871",
      provider: "Vimeo",
      sync: false,
    });
    mocks.mediaDetails.mockResolvedValue({
      title: "The New Vimeo Player",
      author: "Vimeo",
      thumbnail: null,
      provider: "Vimeo",
      duration: 62,
    });
    const media = await resolveMedia("https://vimeo.com/76979871", lookups());
    expect(media).toMatchObject({
      status: "ready",
      embed: { kind: "iframe", src: "https://player.vimeo.com/video/76979871" },
      details: { title: "The New Vimeo Player" },
    });
    expect(media.limitations).not.toContain("lookupNeeded");
  });
  it("reports blocked and unavailable lookups without an embed", async () => {
    mocks.resolvePlayer.mockResolvedValueOnce({ kind: "external", reason: "blocked", sync: false });
    const blocked = await resolveMedia("https://vimeo.com/1", lookups());
    expect(blocked).toMatchObject({ status: "blocked", embed: null });
    expect(blocked.support.web.embed).toBe(false);
    mocks.resolvePlayer.mockRejectedValueOnce(new Error("network"));
    const down = await resolveMedia("https://vk.com/video-1_2", lookups());
    expect(down).toMatchObject({ status: "unavailable", embed: null });
  });
  it("makes no player request for invalid or ready links, and scans only unknown sites", async () => {
    mocks.scanSource.mockResolvedValue({
      resolution: { kind: "external", reason: "notFound", sync: false },
      scan: null,
    });
    await resolveMedia("https://films.example-cinema.net/watch/1", lookups());
    expect(mocks.scanSource).toHaveBeenCalledWith("https://films.example-cinema.net/watch/1");
    await resolveMedia("https://films.example-cinema.net/watch/1", lookups(), false);
    expect(mocks.scanSource).toHaveBeenCalledOnce();
    await resolveMedia("javascript:alert(1)", lookups());
    expect(mocks.resolvePlayer).not.toHaveBeenCalled();
    expect(mocks.mediaDetails).not.toHaveBeenCalled();
    await resolveMedia("https://youtu.be/dQw4w9WgXcQ", lookups());
    expect(mocks.resolvePlayer).not.toHaveBeenCalled();
    expect(mocks.mediaDetails).toHaveBeenCalledOnce();
    expect(mocks.scanSource).toHaveBeenCalledOnce();
  });
  const pageScan = {
    source: "page",
    players: [],
    video: 0,
    audio: 0,
    formats: [],
    captions: false,
    embeds: [],
    ads: false,
    stream: null,
    refusal: null,
  } as const;
  const hls = {
    format: "hls",
    timing: "vod",
    protection: "none",
    drmSystems: [],
    renditions: 4,
    audioOnly: false,
    maxHeight: 1080,
    codecs: [],
    features: [],
    durationSeconds: 634,
  } as const;
  it("a found player plays per person everywhere and is never official", async () => {
    mocks.scanSource.mockResolvedValueOnce({
      resolution: {
        kind: "iframe",
        src: "https://players.brightcove.net/1/abc_default/index.html?videoId=2",
        provider: "players.brightcove.net",
        presentation: "discovered",
        sync: false,
      },
      scan: { ...pageScan, players: ["Brightcove"], video: 1 },
    });
    const media = await resolveMedia("https://news.example-site.org/clip", lookups());
    expect(media).toMatchObject({
      status: "ready",
      providerName: "players.brightcove.net",
      embed: { kind: "iframe" },
      support: {
        web: { embed: true, sync: false, playPause: false },
        desktop: { embed: true, sync: false, playPause: false },
        android: { embed: true, sync: false, playPause: false },
      },
      limitations: ["discoveredPlayer"],
      scan: { players: ["Brightcove"] },
    });
    expect(canQueue(media.status)).toBe(true);
    mocks.scanSource.mockResolvedValueOnce({
      resolution: {
        kind: "iframe",
        src: "https://news.example-site.org/clip",
        provider: "news.example-site.org",
        presentation: "source-page",
        sync: false,
      },
      scan: { ...pageScan, video: 1 },
    });
    expect(
      (await resolveMedia("https://news.example-site.org/clip", lookups())).limitations,
    ).toEqual(["originalPage"]);
  });
  it("reads a direct stream: clear HLS plays everywhere on the shared timeline, DASH is recognised, encrypted and DRM are protected", async () => {
    expect(detectMedia("https://cdn.example-media.net/v/master.m3u8")).toMatchObject({
      status: "stream",
      embed: null,
      limitations: [],
      support: { web: { sync: true }, desktop: { sync: true }, android: { sync: true } },
    });
    expect(detectMedia("https://origin.example-media.net/tears.mp4/.m3u8").status).toBe("stream");
    expect(detectMedia("https://cdn.example-media.net/live/manifest.mpd")).toMatchObject({
      status: "unsupported",
      limitations: ["streamNoPlayer"],
    });
    expect(detectMedia("http://cdn.example-media.net/v/master.m3u8").status).toBe("invalid");
    const scanned = (stream: object) => ({
      resolution: { kind: "external", reason: "unsupported", sync: false },
      scan: { ...pageScan, source: "stream", formats: ["hls"], stream: { ...hls, ...stream } },
    });
    mocks.scanSource.mockResolvedValueOnce(scanned({}));
    const clear = await resolveMedia("https://cdn.example-media.net/v/master.m3u8", lookups());
    expect(clear).toMatchObject({
      status: "stream",
      mediaType: "video",
      embed: null,
      limitations: [],
      support: {
        web: { embed: true, playPause: true, seek: true, sync: true },
        desktop: { embed: true, playPause: true, seek: true, sync: true },
        android: { embed: true, playPause: true, seek: true, sync: true },
      },
    });
    expect(canQueue(clear.status)).toBe(true);
    mocks.scanSource.mockResolvedValueOnce(scanned({ timing: "live" }));
    const live = await resolveMedia("https://cdn.example-media.net/v/master.m3u8", lookups());
    expect(live).toMatchObject({
      status: "stream",
      mediaType: "live",
      limitations: ["livePauseOnly"],
      support: { web: { seek: false, sync: true }, desktop: { seek: false, sync: true } },
    });
    mocks.scanSource.mockResolvedValueOnce(scanned({ format: "dash" }));
    const dash = await resolveMedia("https://cdn.example-media.net/live/manifest.mpd", lookups());
    expect(dash).toMatchObject({ status: "unsupported", limitations: ["streamNoPlayer"] });
    mocks.scanSource.mockResolvedValueOnce(scanned({ protection: "sample-aes" }));
    const aes = await resolveMedia("https://cdn.example-media.net/v/master.m3u8", lookups());
    expect(aes).toMatchObject({ status: "protected", limitations: ["encrypted"] });
    mocks.scanSource.mockResolvedValueOnce(
      scanned({ format: "dash", protection: "drm", drmSystems: ["widevine"], timing: "live" }),
    );
    const drm = await resolveMedia("https://cdn.example-media.net/live/manifest.mpd", lookups());
    expect(drm).toMatchObject({ status: "protected", mediaType: "live", limitations: ["drm"] });
    for (const media of [dash, aes, drm]) {
      expect(canQueue(media.status)).toBe(false);
      expect(Object.values(media.support).some((s) => s.embed)).toBe(false);
    }
    for (const media of [clear, live, dash, aes, drm])
      expect(JSON.stringify(media.scan)).not.toMatch(/variants|https?:\/\//);
  });
  it("reports refusals as they are, never as a player", async () => {
    const refused = (refusal: string, reason = "blocked") => ({
      resolution: { kind: "external", reason, sync: false },
      scan: { ...pageScan, refusal },
    });
    mocks.scanSource.mockResolvedValueOnce(refused("challenge"));
    expect(await resolveMedia("https://guarded.example-site.org/v", lookups())).toMatchObject({
      status: "blocked",
      embed: null,
      limitations: ["botProtection"],
    });
    mocks.scanSource.mockResolvedValueOnce(refused("frame"));
    expect(
      (await resolveMedia("https://guarded.example-site.org/v", lookups())).limitations,
    ).toEqual(["embedBlocked"]);
    mocks.scanSource.mockResolvedValueOnce(refused("notFound", "notFound"));
    const empty = await resolveMedia("https://plain.example-site.org/", lookups());
    expect(empty).toMatchObject({ status: "unsupported", limitations: ["noPlayerFound"] });
    expect(canQueue(empty.status)).toBe(false);
    mocks.scanSource.mockResolvedValueOnce(
      refused("challenge", "blocked"),
    );
    expect(
      await resolveMedia("https://cdn.example-media.net/v/master.m3u8", lookups()),
    ).toMatchObject({ status: "blocked", limitations: ["botProtection"] });
  });
});

describe("permissions", () => {
  it("native resolve needs a bearer token and active membership", async () => {
    const link = { url: "https://youtu.be/dQw4w9WgXcQ" };
    expect((await resolveRoute(post(link, null), params)).status).toBe(401);
    mocks.roomSource.mockResolvedValueOnce("auth");
    expect((await resolveRoute(post(link), params)).status).toBe(401);
    mocks.roomSource.mockResolvedValueOnce(null);
    const outsider = await resolveRoute(post(link), params);
    expect(outsider.status).toBe(404);
    expect(mocks.mediaDetails).not.toHaveBeenCalled();
    mocks.roomSource.mockResolvedValueOnce("https://youtu.be/aaaaaaaaaaa");
    const member = await resolveRoute(post(link), params);
    expect(member.status).toBe(200);
    expect(member.headers.get("cache-control")).toBe("private, no-store");
    expect((await member.json()).media).toMatchObject({ status: "ready", provider: "youtube" });
  });
  it("native resolve accepts only { url } in the body", async () => {
    for (const body of [{}, { url: 1 }, { url: "https://youtu.be/x", room: roomId }])
      expect((await resolveRoute(post(body), params)).status).toBe(400);
    expect(mocks.roomSource).not.toHaveBeenCalled();
  });
  it("the website preview has the same membership rule", async () => {
    mocks.roomSource.mockResolvedValueOnce("auth");
    expect(await previewMedia(roomId, "https://youtu.be/dQw4w9WgXcQ")).toEqual({ ok: false, code: "auth" });
    mocks.roomSource.mockResolvedValueOnce(null);
    expect(await previewMedia(roomId, "https://youtu.be/dQw4w9WgXcQ")).toEqual({ ok: false, code: "failed" });
    expect(await previewMedia("not-a-room", "https://youtu.be/dQw4w9WgXcQ")).toEqual({ ok: false, code: "invalid" });
    mocks.roomSource.mockResolvedValueOnce("https://youtu.be/aaaaaaaaaaa");
    const ok = await previewMedia(roomId, "https://youtu.be/dQw4w9WgXcQ");
    expect(ok.ok && ok.media.status).toBe("ready");
  });
});
