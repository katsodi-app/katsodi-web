import { syncSource as syncKind } from "../../src/lib/playback";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ currentAccount: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  currentAccount: mocks.currentAccount,
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import {
  catchUpRate,
  drifted,
  expectedPosition,
  fixGap,
  nextLead,
  seekAway,
  seekJump,
  syncableVideoId,
  syncSource,
  type PlaybackState,
} from "../../src/lib/playback";
import { updatePlayback } from "../../src/lib/server/room-actions";
import { adapterKind } from "../../src/lib/player-adapters";
import { initialResult } from "../../src/lib/server/contracts";

const room = "20000000-0000-4000-8000-000000000001";
const video = "https://www.youtube.com/watch?v=M7lc1UVf-VE";
const state = (s: "playing" | "paused", position: number): PlaybackState => ({
  state: s,
  position,
  updated_at: "2026-11-04T12:00:00.000Z",
  source_url: video,
});
const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

describe("timeline math", () => {
  it("advances only while playing", () => {
    expect(expectedPosition(state("playing", 10), 2500)).toBe(12.5);
    expect(expectedPosition(state("paused", 10), 2500)).toBe(10);
    expect(expectedPosition(state("playing", 10), -50)).toBe(10);
  });
  it("leaves a gap of up to 4 seconds alone while playing, 1 second while paused", () => {
    expect(drifted(10, 13.9)).toBe(false);
    expect(drifted(10, 14.1)).toBe(true);
    expect(drifted(12, 9.5)).toBe(false);
    expect(drifted(12, 7.5)).toBe(true);
    expect(drifted(10, 10.9, true)).toBe(false);
    expect(drifted(10, 11.2, true)).toBe(true);
  });
  it("closes a gap of 1 to 4 seconds with speed where the player has one", () => {
    expect(catchUpRate(2, 1)).toBe(1.1); // behind: faster
    expect(catchUpRate(-1.4, 1)).toBe(0.93); // ahead: slower
    expect(catchUpRate(0.6, 1.1)).toBe(1.1); // still closing
    expect(catchUpRate(0.2, 1.1)).toBe(1); // on time
    expect(catchUpRate(5, 1.1)).toBe(1); // a seek instead
  });
  it("waits longer between catch-up seeks that do not help", () => {
    expect(fixGap(0)).toBe(30000);
    expect(fixGap(1)).toBe(60000);
    expect(fixGap(2)).toBe(120000);
    expect(fixGap(3)).toBe(120000);
    expect(fixGap(9)).toBe(120000);
  });
  it("publishes a host's jump only when it leaves where the room is", () => {
    const playing = state("playing", 100);
    // A device's own catch-up seek landing late: near the room, not published.
    expect(seekAway(101.5, playing, 0)).toBe(false);
    expect(seekAway(112, playing, 10000)).toBe(false);
    // A real seek away from the room.
    expect(seekAway(160, playing, 0)).toBe(true);
    expect(seekAway(101.5, state("paused", 100), 0)).toBe(true);
    expect(seekAway(5, null, 0)).toBe(true);
  });
  it("learns how far a seek lands behind", () => {
    expect(nextLead(0, 0.5)).toBeCloseTo(0.4);
    expect(nextLead(0.4, -0.2)).toBeCloseTo(0.24);
    expect(nextLead(1.9, 1)).toBe(2);
    expect(nextLead(0.3, -1)).toBe(0);
    expect(nextLead(0.3, 10)).toBe(0.3); // not a seek that missed
  });
  it("tells a seek from a stall", () => {
    const last = { position: 50, at: 0, playing: true };
    expect(seekJump(last, 51, 1000)).toBe(false); // on time
    expect(seekJump(last, 50.2, 3000)).toBe(false); // buffering: fell behind
    expect(seekJump(last, 58, 1000)).toBe(true); // jumped ahead
    expect(seekJump(last, 40, 1000)).toBe(true); // went back
  });
  it("reads YouTube video ids only from exact YouTube hosts", () => {
    expect(syncableVideoId(video)).toBe("M7lc1UVf-VE");
    expect(syncableVideoId("https://youtu.be/M7lc1UVf-VE")).toBe("M7lc1UVf-VE");
    for (const url of [
      "https://vimeo.com/76979871",
      "https://www.youtube.com/channel/abc",
      "https://evil-youtube.com/watch?v=M7lc1UVf-VE",
      "javascript:alert(1)",
    ])
      expect(syncableVideoId(url), url).toBeNull();
  });
  it("syncs YouTube, Vimeo and SoundCloud sources and nothing else", () => {
    expect(syncSource(video)).toBe("youtube");
    expect(syncSource("https://vimeo.com/76979871")).toBe("vimeo");
    expect(syncSource("https://soundcloud.com/forss/flickermood")).toBe(
      "soundcloud",
    );
    expect(
      syncSource("https://open.spotify.com/track/4HCOHRCSQelz2GPX8iTamO"),
    ).toBe("spotify");
    expect(
      syncSource(
        "https://open.spotify.com/intl-de/track/4HCOHRCSQelz2GPX8iTamO",
      ),
    ).toBe("spotify");
    for (const url of [
      "https://www.netflix.com/watch/81234567",
      "https://play.hbomax.com/video/watch/a/b",
      "https://www.primevideo.com/detail/0ABC",
      "https://www.disneyplus.com/play/abc",
      "https://www.crunchyroll.com/watch/GY1XX/abc",
    ])
      expect(syncSource(url), url).toBe("service");
    for (const url of [
      "https://netflix.com.evil.org/watch/1",
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
      "https://www.dailymotion.com/video/x7tgad0",
      "https://rutube.ru/video/abc/",
      "https://player.vimeo.com/video/1",
      "https://vimeo.com.evil.org/1",
      "http://vimeo.com/1",
    ])
      expect(syncSource(url), url).toBeNull();
  });
  it("maps embed URLs to adapters by exact official player host", () => {
    expect(adapterKind("https://www.youtube.com/embed/M7lc1UVf-VE")).toBe(
      "youtube",
    );
    expect(adapterKind("https://player.vimeo.com/video/1")).toBe("vimeo");
    expect(adapterKind("https://w.soundcloud.com/player/?url=x")).toBe(
      "soundcloud",
    );
    for (const url of [
      "https://player.vimeo.com.evil.org/video/1",
      "http://player.vimeo.com/video/1",
      "https://geo.dailymotion.com/player.html?video=x1",
      "not a url",
    ])
      expect(adapterKind(url), url).toBeNull();
  });
});

describe("updatePlayback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentAccount.mockResolvedValue({
      client: { rpc: mocks.rpc },
      user: { id: "verified-user" },
    });
    mocks.rpc.mockResolvedValue({ data: state("playing", 30), error: null });
  });
  it("rejects malformed input before touching the database", async () => {
    for (const entries of [
      { room: "not-a-uuid", source: video, state: "playing", position: "1" },
      {
        room,
        source: "https://www.dailymotion.com/video/x1",
        state: "playing",
        position: "1",
      },
      { room, source: video, state: "rewind", position: "1" },
      { room, source: video, state: "playing", position: "-1" },
      { room, source: video, state: "playing", position: "NaN" },
      { room, source: video, state: "playing", position: "Infinity" },
      { room, source: video, state: "playing", position: "172801" },
    ])
      expect(
        await updatePlayback(initialResult, form(entries)),
        JSON.stringify(entries),
      ).toEqual({ status: "error", code: "invalid" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("requires a verified account and never sends a client actor", async () => {
    mocks.currentAccount.mockResolvedValueOnce({
      client: { rpc: mocks.rpc },
      user: null,
    });
    const entries = {
      room,
      source: video,
      state: "playing",
      position: "30.12345",
      user: "someone-else",
    };
    expect(await updatePlayback(initialResult, form(entries))).toMatchObject({
      code: "auth",
    });
    expect(await updatePlayback(initialResult, form(entries))).toEqual({
      status: "success",
      code: "saved",
      playback: state("playing", 30),
    });
    expect(mocks.rpc).toHaveBeenCalledWith("set_room_playback", {
      p_room: room,
      p_source: video,
      p_state: "playing",
      p_position: 30.123,
    });
  });
  it("maps database refusals without leaking details", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "slow_down" },
    });
    const entries = { room, source: video, state: "paused", position: "3" };
    expect(await updatePlayback(initialResult, form(entries))).toEqual({
      status: "error",
      code: "rateLimit",
    });
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "forbidden" },
    });
    expect(await updatePlayback(initialResult, form(entries))).toEqual({
      status: "error",
      code: "failed",
    });
  });
});

describe("VK Video on the shared timeline", () => {
  it("syncs VK video links and VK's own players with the player API", () => {
    expect(syncSource("https://vkvideo.ru/video-218668913_456242265")).toBe(
      "vk",
    );
    expect(syncSource("https://vk.com/video-1_2")).toBe("vk");
    expect(
      adapterKind(
        "https://vkvideo.ru/video_ext.php?oid=-1&id=2&hash=0123abcd&hd=2&js_api=1",
      ),
    ).toBe("vk");
    // Without the API flag (an old export code) the player cannot be driven.
    expect(
      adapterKind("https://vkvideo.ru/video_ext.php?oid=-1&id=2&hash=0123abcd"),
    ).toBeNull();
    expect(
      adapterKind("https://evil.example/video_ext.php?js_api=1"),
    ).toBeNull();
  });
});
describe("sync kinds of the new players", () => {
  it("keeps Twitch on its Embed API and the <video> players on their frame", () => {
    expect(syncKind("https://www.twitch.tv/videos/2290112233")).toBe("twitch");
    expect(syncKind("https://www.twitch.tv/somechannel")).toBe("twitch");
    expect(syncKind("https://kick.com/xqc")).toBe("frame");
    expect(
      syncKind(
        "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view",
      ),
    ).toBe("frame");
    expect(syncKind("https://ok.ru/video/8540390816")).toBe("frame");
    expect(syncKind("https://www.twitch.tv/directory")).toBeNull();
  });
});
