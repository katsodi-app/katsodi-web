import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ page: vi.fn() }));
vi.mock(
  "../../src/lib/server/public-player-request",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    publicPlayerPage: mocks.page,
  }),
);
import {
  analyzeDash,
  analyzeHls,
  manifestPath,
  mergeVariant,
  sniffManifest,
} from "@/lib/stream-manifest";
import { pagePlayerSignals } from "@/lib/server/page-player-parser";
import { playableStream, scanSource } from "@/lib/server/media-scan";
import { PublicPageError } from "@/lib/server/public-player-request";
import { mediaFilePath } from "@/lib/providers";

// Synthetic fixtures written for these tests (no third-party pages).
const master = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",URI="subs/en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Commentary",URI="audio/c.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",SUBTITLES="subs"
video/360.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",VIDEO-RANGE=PQ
video/1080.m3u8
`;
const vod = `#EXTM3U
#EXT-X-TARGETDURATION:10
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:10.0,
seg0.ts
#EXT-X-DISCONTINUITY
#EXTINF:9.5,
seg1.ts
#EXT-X-ENDLIST
`;

describe("HLS", () => {
  it("reads a master playlist's renditions without its media playlists", () => {
    const info = analyzeHls(master);
    expect(info).toMatchObject({
      format: "hls",
      playlist: "master",
      renditions: 2,
      maxHeight: 1080,
      protection: "none",
      audioOnly: false,
      timing: "unknown",
      variants: ["video/360.m3u8", "video/1080.m3u8"],
    });
    expect(info.codecs).toEqual(["avc1.4d401e", "mp4a.40.2", "avc1.640028"]);
    expect(info.features).toEqual(expect.arrayContaining(["subtitles", "alternateAudio", "hdr"]));
  });
  it("tells on demand, event and live media playlists apart", () => {
    expect(analyzeHls(vod)).toMatchObject({
      playlist: "media",
      timing: "vod",
      durationSeconds: 20,
      features: ["discontinuity"],
    });
    const event = vod.replace("VOD", "EVENT").replace("#EXT-X-ENDLIST\n", "");
    expect(analyzeHls(event)).toMatchObject({ timing: "event", durationSeconds: null });
    const live = vod.replace("#EXT-X-PLAYLIST-TYPE:VOD\n", "").replace("#EXT-X-ENDLIST\n", "");
    expect(analyzeHls(live).timing).toBe("live");
  });
  it("reports encryption and DRM from keys without fetching them", () => {
    const key = (line: string) => vod.replace("#EXTINF:10.0,", `${line}\n#EXTINF:10.0,`);
    expect(analyzeHls(key('#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.org/k"')).protection).toBe("aes-128");
    expect(analyzeHls(key('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="k.bin",IV=0x1')).protection).toBe("sample-aes");
    expect(analyzeHls(key('#EXT-X-KEY:METHOD=NONE')).protection).toBe("none");
    expect(
      analyzeHls(key('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://id",KEYFORMAT="com.apple.streamingkeydelivery"')),
    ).toMatchObject({ protection: "drm", drmSystems: ["fairplay"] });
    expect(
      analyzeHls(
        master.replace(
          "#EXT-X-VERSION:6",
          '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES-CTR,URI="data:text/plain;base64,AA",KEYFORMAT="urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed"',
        ),
      ),
    ).toMatchObject({ protection: "drm", drmSystems: ["widevine"] });
  });
  it("notes byte ranges, ad markers and audio-only masters", () => {
    expect(
      analyzeHls(vod.replace("seg0.ts", '#EXT-X-BYTERANGE:1000@0\nall.ts').replace("#EXT-X-DISCONTINUITY", "#EXT-X-CUE-OUT:30")).features,
    ).toEqual(expect.arrayContaining(["byteRange", "adMarkers"]));
    const audio = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.5"\na.m3u8\n`;
    expect(analyzeHls(audio)).toMatchObject({ audioOnly: true, maxHeight: null });
  });
  it("folds the first rendition's timing and encryption into the master", () => {
    const merged = mergeVariant(
      analyzeHls(master),
      analyzeHls(vod.replace("#EXTINF:10.0,", '#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:10.0,')),
    );
    expect(merged).toMatchObject({ playlist: "master", timing: "vod", protection: "aes-128", renditions: 2 });
  });
});

describe("DASH", () => {
  const mpd = (head: string, body = "") => `<?xml version="1.0"?>
<!-- comment -->
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" xmlns:cenc="urn:mpeg:cenc:2013" ${head}>
  <Period id="1">
    <AdaptationSet contentType="video" mimeType="video/mp4">${body}
      <Representation id="v1" codecs="avc1.4d401f" width="1280" height="720" bandwidth="1"/>
    </AdaptationSet>
    <AdaptationSet contentType="audio" mimeType="audio/mp4">
      <Representation id="a1" codecs="mp4a.40.2" bandwidth="1"/>
    </AdaptationSet>
  </Period>
</MPD>`;
  it("reads static and dynamic presentations", () => {
    expect(analyzeDash(mpd('type="static" mediaPresentationDuration="PT1H2M3.5S"'))).toMatchObject({
      format: "dash",
      timing: "vod",
      protection: "none",
      renditions: 2,
      maxHeight: 720,
      audioOnly: false,
      durationSeconds: 3724,
    });
    expect(analyzeDash(mpd('type="dynamic"')).timing).toBe("live");
  });
  it("names DRM systems from ContentProtection", () => {
    const info = analyzeDash(
      mpd(
        'type="static"',
        `<ContentProtection schemeIdUri="urn:mpeg:dash:mp4protection:2011" value="cenc" cenc:default_KID="1"/>
         <ContentProtection schemeIdUri="urn:uuid:EDEF8BA9-79D6-4ACE-A3C8-27DCD51D21ED"/>
         <ContentProtection schemeIdUri="urn:uuid:9a04f079-9840-4286-ab92-e65be0885f95"/>`,
      ),
    );
    expect(info.protection).toBe("drm");
    expect(info.drmSystems).toEqual(["cenc", "widevine", "playready"]);
  });
  it("sniffs manifests and manifest paths", () => {
    expect(sniffManifest("﻿#EXTM3U\n")).toBe("hls");
    expect(sniffManifest(mpd('type="static"'))).toBe("dash");
    expect(sniffManifest("<!doctype html><video>")).toBeNull();
    expect(manifestPath(new URL("https://a.example.org/x/tears.mp4/.m3u8"))).toBe("hls");
    expect(manifestPath(new URL("https://a.example.org/v.ism/Manifest(format=mpd-time-csf)"))).toBe("dash");
    expect(manifestPath(new URL("https://a.example.org/live.mpd?token=1"))).toBe("dash");
    expect(manifestPath(new URL("https://a.example.org/watch"))).toBeNull();
  });
  it("reads a wiki's file description page as a page, not as the file", () => {
    expect(mediaFilePath(new URL("https://commons.wikimedia.org/wiki/File:Clip.webm"))).toBe(false);
    expect(mediaFilePath(new URL("https://ru.wikipedia.org/wiki/%D0%A4%D0%B0%D0%B9%D0%BB:Clip.webm"))).toBe(false);
    expect(mediaFilePath(new URL("https://upload.wikimedia.org/wikipedia/commons/a/ab/Clip.webm"))).toBe(true);
  });
});

describe("page inventory", () => {
  const page = "https://site.example.org/watch";
  it("names player libraries, media elements and formats without reading script output", () => {
    const { inventory, native } = pagePlayerSignals(
      `<script src="https://cdn.example.net/npm/hls.js@1/dist/hls.min.js"></script>
       <video id="v" controls><source src="/v.m3u8" type="application/x-mpegURL"><track kind="captions" src="c.vtt"></video>
       <audio class="able" data-able-player><source src="a.mp3"><source src="a.ogg"></audio>
       <video src="blob:https://site.example.org/1"></video><video src="data:video/mp4;base64,AA"></video>
       <script>var p = new Plyr("#v"); var cfg = {"file":"https://cdn.example.net/live/index.mpd"};</script>`,
      page,
    );
    expect(native).toBe(true);
    expect(inventory.players).toEqual(expect.arrayContaining(["hls.js", "Able Player", "Plyr"]));
    expect(inventory).toMatchObject({ video: 3, audio: 1, captions: true, ads: false });
    expect(inventory.formats).toEqual(expect.arrayContaining(["hls", "mp3", "ogg", "dash"]));
    expect(inventory.formats).not.toContain("mp4");
  });
  it("builds providers' official embeds from their documented data attributes", () => {
    const frames = (html: string) => pagePlayerSignals(html, page).frames;
    expect(
      frames(
        '<video-js data-account="1234567890" data-player="AbC12" data-embed="default" data-video-id="ref:clip-1" controls></video-js>',
      ),
    ).toEqual([
      "https://players.brightcove.net/1234567890/AbC12_default/index.html?videoId=ref%3Aclip-1",
    ]);
    expect(
      frames(
        '<video data-account="42" data-video-id="99"></video><script src="https://players.brightcove.net/42/xyz_default/index.min.js"></script>',
      ),
    ).toEqual(["https://players.brightcove.net/42/xyz_default/index.html?videoId=99"]);
    expect(frames('<div class="wistia_embed wistia_async_abc123xyz"></div>')).toEqual([
      "https://fast.wistia.net/embed/iframe/abc123xyz",
    ]);
    expect(frames('<script src="https://cdn.jwplayer.com/players/AbCdEf12-XyZ98765.js"></script>')).toEqual([
      "https://cdn.jwplayer.com/players/AbCdEf12-XyZ98765.html",
    ]);
    expect(frames('<mux-player playback-id="a4nOgmxGWg6gULfcBbAa00gXyfcwPnAFldF8RdsNyk8M"></mux-player>')).toEqual([
      "https://player.mux.com/a4nOgmxGWg6gULfcBbAa00gXyfcwPnAFldF8RdsNyk8M",
    ]);
    expect(frames('<mux-player playback-id="a4nOgmxGWg6gULfcBbAa00" playback-token="x"></mux-player>')).toEqual([]);
    expect(frames('<lite-youtube videoid="dQw4w9WgXcQ"></lite-youtube>')).toEqual([
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    ]);
    // Malformed ids build nothing.
    expect(frames('<video-js data-account="12a" data-player="p" data-video-id="1"></video-js>')).toEqual([]);
    expect(frames('<lite-youtube videoid="x"></lite-youtube>')).toEqual([]);
  });
  it("ignores ads, captchas and trackers as players, but notes ads", () => {
    const signals = pagePlayerSignals(
      `<iframe src="https://imasdk.googleapis.com/js/core/bridge.html" allowfullscreen></iframe>
       <iframe src="https://www.google.com/recaptcha/api2/anchor"></iframe>
       <iframe src="https://player.example.net/embed/7" allowfullscreen></iframe>
       <script src="https://imasdk.googleapis.com/js/sdkloader/ima3.js"></script>`,
      page,
    );
    expect(signals.frames).toEqual(["https://player.example.net/embed/7"]);
    expect(signals.inventory).toMatchObject({ ads: true, embeds: ["player.example.net"] });
  });
  it("reads audio metadata and platform hints", () => {
    const signals = pagePlayerSignals(
      `<meta property="og:platform" content="PeerTube">
       <script type="application/ld+json">{"@type":["AudioObject"],"embedUrl":"https://audio.example.net/embed/5"}</script>`,
      page,
    );
    expect(signals.frames).toEqual(["https://audio.example.net/embed/5"]);
    expect(signals.inventory.players).toEqual(["PeerTube"]);
  });
});

describe("scanSource", () => {
  const doc = (url: string, body: string, headers: Record<string, string> = {}) => ({
    url,
    body,
    headers: new Headers(headers),
  });
  beforeEach(() => vi.resetAllMocks());
  it("reads a linked manifest and only its first rendition: never segments or keys", async () => {
    mocks.page
      .mockResolvedValueOnce(doc("https://cdn.example-media.net/s1/master.m3u8", master))
      .mockResolvedValueOnce(
        doc(
          "https://cdn.example-media.net/s1/video/360.m3u8",
          vod.replace("#EXTINF:10.0,", '#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.org/k"\n#EXTINF:10.0,'),
        ),
      );
    const { resolution, scan } = await scanSource("https://cdn.example-media.net/s1/master.m3u8");
    expect(resolution).toMatchObject({ kind: "external", reason: "unsupported" });
    expect(scan).toMatchObject({
      source: "stream",
      formats: ["hls"],
      stream: { format: "hls", timing: "vod", protection: "aes-128", renditions: 2, maxHeight: 1080 },
    });
    expect(mocks.page.mock.calls.map((c) => [c[0], c[3]])).toEqual([
      ["https://cdn.example-media.net/s1/master.m3u8", "manifest"],
      ["https://cdn.example-media.net/s1/video/360.m3u8", "manifest"],
    ]);
    expect(JSON.stringify(scan)).not.toContain("360.m3u8");
  });
  it("reads a link served as a manifest without an extension as a stream", async () => {
    mocks.page
      .mockRejectedValueOnce(new PublicPageError("unavailable", "type", "application/dash+xml"))
      .mockResolvedValueOnce(
        doc("https://cdn.example-media.net/s2/play", '<MPD type="dynamic"><Period><AdaptationSet contentType="audio"><Representation/></AdaptationSet></Period></MPD>'),
      );
    const { scan } = await scanSource("https://cdn.example-media.net/s2/play");
    expect(scan?.stream).toMatchObject({ format: "dash", timing: "live", audioOnly: true });
  });
  it("reports a bot challenge and a missing stream instead of working around them", async () => {
    mocks.page.mockRejectedValueOnce(new PublicPageError("blocked", "challenge"));
    expect(await scanSource("https://guarded.example-site.org/v1")).toMatchObject({
      resolution: { kind: "external", reason: "blocked" },
      scan: { source: "page", refusal: "challenge" },
    });
    expect(mocks.page).toHaveBeenCalledOnce();
    mocks.page.mockRejectedValueOnce(new PublicPageError("unavailable", "notFound"));
    expect(await scanSource("https://cdn.example-media.net/gone.m3u8")).toMatchObject({
      resolution: { kind: "external", reason: "notFound" },
      scan: { source: "stream", refusal: "notFound", stream: null },
    });
  });
  it("finds a provider's official player behind data attributes and checks its frame policy", async () => {
    mocks.page
      .mockResolvedValueOnce(
        doc(
          "https://news.example-site.org/clip",
          '<video-js data-account="42" data-player="p1" data-embed="default" data-video-id="7"></video-js><script src="https://players.brightcove.net/42/p1_default/index.min.js"></script>',
        ),
      )
      .mockResolvedValueOnce(
        doc("https://players.brightcove.net/42/p1_default/index.html?videoId=7", '<video-js></video-js>'),
      );
    const { resolution, scan } = await scanSource("https://news.example-site.org/clip");
    expect(resolution).toMatchObject({
      kind: "iframe",
      src: "https://players.brightcove.net/42/p1_default/index.html?videoId=7",
      presentation: "discovered",
    });
    expect(scan).toMatchObject({ players: expect.arrayContaining(["Brightcove", "Video.js"]), refusal: null });
  });
  it("says when a page's player refuses to be framed", async () => {
    mocks.page.mockResolvedValueOnce(
      doc("https://framed.example-site.org/v", "<video controls src=/a.mp4></video>", {
        "content-security-policy": "frame-ancestors 'self'",
      }),
    );
    expect(await scanSource("https://framed.example-site.org/v")).toMatchObject({
      resolution: { kind: "external", reason: "blocked" },
      scan: { refusal: "frame", video: 1, formats: ["mp4"] },
    });
  });
  it("follows a page that only redirects with a meta refresh", async () => {
    mocks.page
      .mockResolvedValueOnce(doc("https://demo.example-site.org/", '<meta http-equiv="refresh" content="0; url=demo/">'))
      .mockResolvedValueOnce(
        doc("https://demo.example-site.org/demo/", '<link rel="stylesheet" href="/css/video-js.min.css"><video controls></video>'),
      );
    const { resolution, scan } = await scanSource("https://demo.example-site.org/");
    expect(resolution).toMatchObject({ kind: "iframe", src: "https://demo.example-site.org/demo/", presentation: "source-page" });
    expect(scan?.players).toEqual(["Video.js"]);
  });
  it("answers repeated links from its cache", async () => {
    mocks.page.mockResolvedValueOnce(doc("https://cached.example-site.org/", "<p>nothing</p>"));
    await scanSource("https://cached.example-site.org/");
    await scanSource("https://cached.example-site.org/");
    expect(mocks.page).toHaveBeenCalledOnce();
  });
  it("gives the players only the room's own clear HLS link", async () => {
    mocks.page
      .mockResolvedValueOnce(doc("https://cdn.example-media.net/p0/master.m3u8", master))
      .mockResolvedValueOnce(doc("https://cdn.example-media.net/p0/video/360.m3u8", vod));
    // The website's room player gets the same link as a "stream" player.
    expect((await scanSource("https://cdn.example-media.net/p0/master.m3u8")).resolution).toEqual({
      kind: "stream",
      src: "https://cdn.example-media.net/p0/master.m3u8",
      provider: "cdn.example-media.net",
      live: false,
      sync: false,
    });
    mocks.page
      .mockResolvedValueOnce(doc("https://cdn.example-media.net/p1/master.m3u8", master))
      .mockResolvedValueOnce(doc("https://cdn.example-media.net/p1/video/360.m3u8", vod));
    expect(await playableStream("https://cdn.example-media.net/p1/master.m3u8")).toEqual({
      src: "https://cdn.example-media.net/p1/master.m3u8",
      format: "hls",
      live: false,
    });
    mocks.page.mockResolvedValueOnce(
      doc("https://cdn.example-media.net/p2/live.m3u8", `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXTINF:6.0,
s0.ts
`),
    );
    expect((await playableStream("https://cdn.example-media.net/p2/live.m3u8"))?.live).toBe(true);
    mocks.page.mockResolvedValueOnce(
      doc(
        "https://cdn.example-media.net/p3/locked.m3u8",
        vod.replace("#EXTINF:10.0,", '#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.org/k"\n#EXTINF:10.0,'),
      ),
    );
    expect(await playableStream("https://cdn.example-media.net/p3/locked.m3u8")).toBeNull();
    mocks.page.mockResolvedValueOnce(
      doc("https://cdn.example-media.net/p4/manifest.mpd", '<MPD type="static"><Period/></MPD>'),
    );
    expect(await playableStream("https://cdn.example-media.net/p4/manifest.mpd")).toBeNull();
    const calls = mocks.page.mock.calls.length;
    expect(await playableStream("https://news.example-site.org/clip-page")).toBeNull();
    expect(await playableStream("http://cdn.example-media.net/p5/master.m3u8")).toBeNull();
    expect(mocks.page.mock.calls.length).toBe(calls);
  });
  it("rejects unsafe links before any request", async () => {
    for (const link of ["http://a.example.org/x.m3u8", "https://127.0.0.1/x", "javascript:alert(1)", "https://user:pw@a.example.org/"])
      expect((await scanSource(link)).scan).toBeNull();
    expect(mocks.page).not.toHaveBeenCalled();
  });
});
