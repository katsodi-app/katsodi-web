import { describe, expect, it } from "vitest";
import { pickMatch, scoreCandidate, type Candidate } from "../../src/lib/server/spotify-match";
import { musicHits } from "../../src/lib/server/youtube-music";

const hit = (title: string, artists: string[], duration: number, source: Candidate["source"] = "songs", id = "abcdefghijk", album = ""): Candidate => ({
  url: `https://www.youtube.com/watch?v=${id}`,
  title,
  artists,
  album,
  duration,
  cover: "",
  kind: source === "songs" ? "song" : "video",
  source,
});
const track = { id: "3iRwigDWGH0z3R3wFmYmBW", title: "Blinding Lights", artists: "The Weeknd", duration: 200 };

describe("Spotify track on YouTube Music", () => {
  it("takes the album recording of the same length", () => {
    const song = hit("Blinding Lights", ["The Weeknd"], 201, "songs", "albumrecord");
    expect(
      pickMatch(track, [
        hit("Blinding Lights (Extended Raversday Remix)", ["The Weekend"], 379),
        hit("Blinding Lights", ["Bossa Nova Covers"], 217),
        song,
      ]),
    ).toBe(song);
  });
  it("reads a video titled Artist - Title", () => {
    const video = hit("The Weeknd - Blinding Lights (Official Audio)", ["The Weeknd"], 202, "youtube");
    expect(pickMatch(track, [video])).toBe(video);
  });
  it("leaves out covers, other songs, other versions and other cuts", () => {
    expect(pickMatch(track, [hit("Blinding Lights", ["Some Band"], 200)])).toBeNull();
    expect(pickMatch(track, [hit("Save Your Tears", ["The Weeknd"], 200)])).toBeNull();
    expect(pickMatch(track, [hit("Blinding Lights (Live)", ["The Weeknd"], 205)])).toBeNull();
    expect(pickMatch(track, [hit("Blinding Lights - Sped Up", ["The Weeknd"], 160)])).toBeNull();
    expect(pickMatch(track, [hit("Blinding Lights", ["The Weeknd"], 260)])).toBeNull();
  });
  it("keeps a version the track itself names", () => {
    const remix = { ...track, title: "Blinding Lights - Chromatics Remix", duration: 300 };
    expect(scoreCandidate(remix, hit("Blinding Lights (Chromatics Remix)", ["The Weeknd", "Chromatics"], 301))).toBeGreaterThan(0.7);
  });
  it("matches with feat. and accents left out", () => {
    const feat = { id: "x".repeat(22), title: "Café (feat. Someone)", artists: "Zoé, Someone", duration: 180 };
    expect(pickMatch(feat, [hit("Cafe", ["Zoe"], 181)])).not.toBeNull();
  });
});

describe("YouTube Music search answer", () => {
  const run = (text: string, page?: string) =>
    page
      ? { text, navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: page } } } } }
      : { text };
  const row = (id: string, title: string, detail: object[]) => ({
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: "https://lh3.googleusercontent.com/x=w120" }] } } },
      flexColumns: [
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [run(title)] } } },
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: detail } } },
      ],
    },
  });
  it("reads title, artists, album and length", () => {
    const answer = {
      contents: [
        row("J7p4bzqLvCw", "Blinding Lights", [
          run("The Weeknd", "MUSIC_PAGE_TYPE_ARTIST"), run(" • "), run("After Hours", "MUSIC_PAGE_TYPE_ALBUM"), run(" • "), run("3:22"),
        ]),
        row("EmJIXxltq1I", "Думала", [
          run("xxxmanera", "MUSIC_PAGE_TYPE_ARTIST"), run(" & "), run("Josodo", "MUSIC_PAGE_TYPE_ARTIST"), run(" • "), run("Думала", "MUSIC_PAGE_TYPE_ALBUM"), run(" • "), run("2:09"),
        ]),
        row("bad", "Not a video", [run("x")]),
      ],
    };
    expect(musicHits(answer, "song")).toEqual([
      { url: "https://www.youtube.com/watch?v=J7p4bzqLvCw", title: "Blinding Lights", artists: ["The Weeknd"], album: "After Hours", duration: 202, cover: "https://lh3.googleusercontent.com/x=w120", kind: "song" },
      { url: "https://www.youtube.com/watch?v=EmJIXxltq1I", title: "Думала", artists: ["xxxmanera", "Josodo"], album: "Думала", duration: 129, cover: "https://lh3.googleusercontent.com/x=w120", kind: "song" },
    ]);
  });
});
