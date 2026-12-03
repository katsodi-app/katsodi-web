import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botNameKey, localBotName } from "@/lib/bot-names";
import { messages } from "@/lib/i18n";

// Every guest bot in the seed has a name in both languages.
const guests = [
  ...readFileSync("supabase/seed/room_bots.sql", "utf8").matchAll(
    /username = '([a-z0-9_]+)'[^\n]*Заглядывает в комнаты фандомов/g,
  ),
].map((m) => m[1]);

describe("guest bot names", () => {
  it("are found in the seed", () => {
    expect(guests.length).toBeGreaterThanOrEqual(12);
  });

  it("have a Russian and an English name each", () => {
    for (const username of guests) {
      const key = botNameKey(username) as keyof typeof messages.ru.native;
      expect(messages.ru.native[key], username).toBeTruthy();
      expect(messages.en.native[key], username).toBeTruthy();
    }
  });

  it("rename bots only", () => {
    const en = messages.en.native as Record<string, string>;
    const bot = { username: "vechernij_chai", display_name: "Вечерний чай", is_bot: true };
    expect(localBotName(bot, en).display_name).toBe("Evening Tea");
    expect(localBotName({ ...bot, is_bot: false }, en).display_name).toBe("Вечерний чай");
    expect(localBotName({ ...bot, username: "listovik" }, en).display_name).toBe("Вечерний чай");
  });
});
