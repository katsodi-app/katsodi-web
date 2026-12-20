import { describe, expect, it } from "vitest";
import { extractLink, isShortMusicLink, normalizeMusicLink } from "../../src/lib/music-links";
import { youtubePlaylistPage } from "../../src/lib/server/playlist-import";

describe("pasted music links", () => {
  it("finds the link in shared text", () => {
    expect(extractLink("Слушай Blinding Lights на #SoundCloud https://on.soundcloud.com/AbCd123.")).toBe(
      "https://on.soundcloud.com/AbCd123",
    );
    expect(extractLink("music.youtube.com/watch?v=abcdefghijk")).toBe("https://music.youtube.com/watch?v=abcdefghijk");
    expect(extractLink("http://soundcloud.com/a/b")).toBe("https://soundcloud.com/a/b");
    expect(extractLink("spotify:album:3iRwigDWGH0z3R3wFmYmBW")).toBe(
      "https://open.spotify.com/album/3iRwigDWGH0z3R3wFmYmBW",
    );
    expect(extractLink("no link here")).toBeNull();
  });
  it("gives every service one spelling", () => {
    expect(normalizeMusicLink("https://music.youtube.com/watch?v=abcdefghijk&si=x")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk",
    );
    expect(normalizeMusicLink("https://music.youtube.com/playlist?list=OLAK5uy_abc&si=x")).toBe(
      "https://www.youtube.com/playlist?list=OLAK5uy_abc",
    );
    expect(normalizeMusicLink("https://youtube.com/shorts/abcdefghijk?feature=share")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk",
    );
    expect(normalizeMusicLink("https://youtu.be/abcdefghijk?si=1")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    // A radio mix is the track alone; a real playlist stays.
    expect(normalizeMusicLink("https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk",
    );
    expect(normalizeMusicLink("https://www.youtube.com/watch?v=abcdefghijk&list=PLx0sYbCqOb8")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk&list=PLx0sYbCqOb8",
    );
    expect(normalizeMusicLink("https://m.soundcloud.com/a/b/?utm_source=clipboard&si=1&in=a/sets/c")).toBe(
      "https://soundcloud.com/a/b",
    );
    expect(normalizeMusicLink("https://open.spotify.com/intl-de/album/3iRwigDWGH0z3R3wFmYmBW?si=1")).toBe(
      "https://open.spotify.com/album/3iRwigDWGH0z3R3wFmYmBW",
    );
    expect(normalizeMusicLink("https://vimeo.com/76979871")).toBe("https://vimeo.com/76979871");
  });
  it("knows the short share links", () => {
    expect(isShortMusicLink("https://on.soundcloud.com/AbCd")).toBe(true);
    expect(isShortMusicLink("https://spotify.link/AbCd")).toBe(true);
    expect(isShortMusicLink("https://soundcloud.com/a/b")).toBe(false);
  });
  it("reads a YouTube playlist page in either format", () => {
    const page = (data: unknown) => `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
    expect(
      youtubePlaylistPage(
        page({
          metadata: { playlistMetadataRenderer: { title: "Album" } },
          a: [
            { lockupViewModel: { contentId: "abcdefghijk", contentType: "LOCKUP_CONTENT_TYPE_VIDEO" } },
            { lockupViewModel: { contentId: "PLnotavideo", contentType: "LOCKUP_CONTENT_TYPE_PLAYLIST" } },
            { playlistVideoRenderer: { videoId: "bcdefghijkl" } },
          ],
        }),
      ),
    ).toEqual({ ids: ["abcdefghijk", "bcdefghijkl"], title: "Album", owner: null });
    expect(youtubePlaylistPage("<html></html>").ids).toEqual([]);
  });
});
