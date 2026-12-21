import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/media-details", () => ({
  mediaDetails: vi.fn(async (url: string) =>
    url.includes("slow")
      ? new Promise((resolve) => setTimeout(() => resolve({ thumbnail: "https://i.ytimg.com/slow.jpg" }), 200))
      : url.includes("none")
        ? null
        : { thumbnail: url.includes("insecure") ? "http://x/y.jpg" : "https://i.ytimg.com/" + url.slice(-3) + ".jpg" },
  ),
}));

import { roomCovers } from "@/lib/server/room-covers";

describe("room covers", () => {
  it("gives music rooms the cover of what they play, within the budget", async () => {
    const covers = await roomCovers([
      { id: "a", format: "music", url: "https://youtube.com/watch?v=abc" },
      { id: "b", format: "video", url: "https://youtube.com/watch?v=vid" },
      { id: "c", format: "music", url: "https://soundcloud.com/none" },
      { id: "d", format: "music", url: "https://insecure.example/x" },
      { id: "e", format: "music", url: "https://slow.example/x" },
      { id: "f", format: "music", url: "" },
    ], 50);
    expect(covers).toEqual({ a: "https://i.ytimg.com/abc.jpg" });
  });
});
