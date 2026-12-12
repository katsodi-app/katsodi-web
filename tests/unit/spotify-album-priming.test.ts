import { describe, expect, it, vi } from "vitest";

// See [[docs/Features/Music Discovery]]: an imported album lists at once.
const fetches = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock("@/lib/server/public-player-request", () => ({
  publicPlayerPage: vi.fn(async (url: string) => {
    fetches.urls.push(url);
    const entity = {
      name: "After Hours",
      subtitle: "The Weeknd",
      coverArt: {
        sources: [{ url: "https://i.scdn.co/image/ab67616d0000b273" }],
      },
      trackList: [
        {
          uri: "spotify:track:0VjIjW4GlUZAMYd2vXMi3b",
          title: "Blinding Lights",
          subtitle: "The Weeknd",
          duration: 200040,
        },
        {
          uri: "spotify:track:6DCZcSspjsKoFjzjrWoCdn",
          title: "In Your Eyes",
          subtitle: "The Weeknd",
          duration: 237520,
        },
      ],
    };
    return {
      body: `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
        { props: { pageProps: { state: { data: { entity } } } } },
      )}</script></html>`,
    };
  }),
}));

import {
  spotifyEmbedEntity,
  spotifyTrackDetails,
} from "../../src/lib/server/spotify-embed";

describe("an album read from Spotify's widget", () => {
  it("gives every track's details without a page per track", async () => {
    const album = await spotifyEmbedEntity("album", "4yP0hdKOZPNshxUOjY0cZj");
    expect(album?.tracks).toHaveLength(2);
    const details = await spotifyTrackDetails("6DCZcSspjsKoFjzjrWoCdn");
    expect(details).toMatchObject({
      title: "In Your Eyes",
      author: "The Weeknd",
      thumbnail: "https://i.scdn.co/image/ab67616d0000b273",
      provider: "Spotify",
      duration: 238,
    });
    expect(fetches.urls).toEqual([
      "https://open.spotify.com/embed/album/4yP0hdKOZPNshxUOjY0cZj",
    ]);
  });
});
