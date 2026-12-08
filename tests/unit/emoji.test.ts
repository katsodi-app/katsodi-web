import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emojiKey, splitEmoji } from "@/lib/emoji";
import { languages, locales } from "@/lib/i18n";

const image = (emoji: string) => `public/emoji/apple/${emojiKey(emoji)}.webp`;

describe("Apple emoji", () => {
  it("names images by code points without the variation selector", () => {
    expect(emojiKey("❤️")).toBe("2764");
    expect(emojiKey("🇵🇱")).toBe("1f1f5-1f1f1");
    expect(emojiKey("👍🏽")).toBe("1f44d-1f3fd");
    expect(emojiKey("👩‍💻")).toBe("1f469-200d-1f4bb");
  });

  it("splits text into plain runs and whole emoji", () => {
    expect(splitEmoji("Привет 👋🏻 и 👨‍👩‍👧!")).toEqual([
      { text: "Привет ", emoji: false },
      { text: "👋🏻", emoji: true },
      { text: " и ", emoji: false },
      { text: "👨‍👩‍👧", emoji: true },
      { text: "!", emoji: false },
    ]);
    expect(splitEmoji("🇺🇸🇵🇱")).toEqual([
      { text: "🇺🇸", emoji: true },
      { text: "🇵🇱", emoji: true },
    ]);
  });

  it("keeps symbols with text presentation and plain text as they are", () => {
    expect(splitEmoji("© 2026 ™ 1 # ↔")).toEqual([
      { text: "© 2026 ™ 1 # ↔", emoji: false },
    ]);
    expect(splitEmoji("")).toEqual([{ text: "", emoji: false }]);
  });

  it("ships an image for every emoji the interface draws", () => {
    for (const emoji of [
      "🤖",
      "🔥",
      "⚠️",
      "❤️",
      ...languages.map((l) => l.flag),
    ])
      expect(existsSync(image(emoji)), emoji).toBe(true);
  });

  it("offers every interface language in the language menu", () => {
    expect(languages.map((l) => l.locale).sort()).toEqual([...locales].sort());
  });
});
