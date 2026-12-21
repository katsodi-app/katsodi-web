import { describe, expect, it } from "vitest";
import { isoSeconds, largestThumbnail } from "@/lib/server/youtube-music";
import { unboxedThumbnail } from "@/lib/server/media-details";

describe("YouTube details", () => {
  it("takes the largest picture on YouTube's hosts only", () => {
    expect(largestThumbnail([
      { url: "https://i.ytimg.com/vi/abcdefghijk/sddefault.jpg?sqp=1", width: 400, height: 225 },
      { url: "https://i.ytimg.com/vi/abcdefghijk/hq720.jpg?sqp=2", width: 853, height: 480 },
      { url: "https://evil.example/big.jpg", width: 4000, height: 4000 },
      { url: "http://i.ytimg.com/vi/abcdefghijk/insecure.jpg", width: 2000, height: 2000 },
    ])).toBe("https://i.ytimg.com/vi/abcdefghijk/hq720.jpg?sqp=2");
    expect(largestThumbnail([{ url: "https://lh3.googleusercontent.com/x=w544-h544", width: 544, height: 544 }]))
      .toBe("https://lh3.googleusercontent.com/x=w544-h544");
    expect(largestThumbnail(null)).toBe("");
  });

  it("reads ISO 8601 lengths", () => {
    expect(isoSeconds("PT3M21S")).toBe(201);
    expect(isoSeconds("PT1H2M")).toBe(3720);
    expect(isoSeconds("P0D")).toBeNull();
    expect(isoSeconds("3:21")).toBeNull();
  });

  it("swaps 4:3 pictures with black bars for the 16:9 one", () => {
    expect(unboxedThumbnail("https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg")).toBe("https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg");
    expect(unboxedThumbnail("https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg")).toBe("https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg");
    expect(unboxedThumbnail("https://i1.sndcdn.com/artworks-x-t500x500.jpg")).toBe("https://i1.sndcdn.com/artworks-x-t500x500.jpg");
    expect(unboxedThumbnail(null)).toBeNull();
  });
});
