import { describe, expect, it } from "vitest";
import { soundcloudSearchPage } from "../../src/lib/server/music-search";
import { readSoundcloudDuration } from "../../src/lib/server/soundcloud-page";
import { detectMedia } from "../../src/lib/media-support";

describe("SoundCloud search page", () => {
  it("reads each sound's link and title, not account pages", () => {
    const html = `<html><noscript><ul><li><a href="/search/sounds">Search for Tracks</a></li></ul><ul>
      <li><h2><a href="/dabbackwood/gul-3">dabbackwood - гуль &amp; co</a></h2></li>
      <li><h2><a href="/someone/sets">Sets</a></h2></li>
      <li><h2><a href="/dabbackwood">dabbackwood</a></h2></li>
      <li><h2><a href="/other/speed">speed prod. maydm</a></h2></li></ul></noscript></html>`;
    expect(soundcloudSearchPage(html)).toEqual([
      { source: "soundcloud", url: "https://soundcloud.com/dabbackwood/gul-3", title: "dabbackwood - гуль & co", artist: "dabbackwood", cover: "", duration: 0 },
      { source: "soundcloud", url: "https://soundcloud.com/other/speed", title: "speed prod. maydm", artist: "other", cover: "", duration: 0 },
    ]);
  });
  it("reads a track page's length", () => {
    const html = `<script>window.__sc_hydration = [{"hydratable":"user","data":{}},{"hydratable":"sound","data":{"full_duration":213890,"duration":213886}}];</script>`;
    expect(readSoundcloudDuration(html)).toBe(214);
    expect(readSoundcloudDuration("<html></html>")).toBeNull();
  });
});

describe("SoundCloud tracks known by id", () => {
  it("are SoundCloud tracks, other API paths are not", () => {
    const track = detectMedia("https://api.soundcloud.com/tracks/2441326638");
    expect(track.provider).toBe("soundcloud");
    expect(track.mediaType).toBe("track");
    expect(detectMedia("https://api.soundcloud.com/users/1").provider).not.toBe("soundcloud");
  });
});
