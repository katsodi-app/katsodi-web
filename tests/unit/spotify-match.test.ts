import { describe, expect, it } from "vitest";
import { pickMatch } from "../../src/lib/server/spotify-match";
import type { VideoHit } from "../../src/lib/server/video-search";

const hit = (title: string, author: string, duration: number, id = "abcdefghijk"): VideoHit => ({
  source: "youtube",
  url: `https://www.youtube.com/watch?v=${id}`,
  title,
  author,
  cover: "",
  duration,
  live: false,
});
const track = { id: "3iRwigDWGH0z3R3wFmYmBW", title: "Blinding Lights", artists: "The Weeknd", duration: 200 };

describe("Spotify track on YouTube", () => {
  it("takes the official version of the same length", () => {
    const official = hit("The Weeknd - Blinding Lights (Official Audio)", "The Weeknd", 201, "officialaud");
    expect(
      pickMatch(track, [hit("Blinding Lights (Live)", "Fan", 240, "liveversion"), hit("Blinding Lights 1 hour", "Loop", 3600), official]),
    ).toBe(official);
  });
  it("leaves out covers, other songs and other cuts", () => {
    expect(pickMatch(track, [hit("Blinding Lights cover", "Someone", 199), hit("Save Your Tears", "The Weeknd", 200)])).toBeNull();
    expect(pickMatch(track, [hit("The Weeknd - Blinding Lights", "The Weeknd", 260)])).toBeNull();
  });
});
