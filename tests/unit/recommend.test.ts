import { describe, expect, it } from "vitest";
import {
  categoryOf,
  emptyTaste,
  languageOf,
  mergeTaste,
  recommendRooms,
  siteOf,
} from "@/lib/recommend";
import { addVisit, parseTaste, tasteSignals } from "@/lib/taste";
import type { NetworkRoom } from "@/lib/server/network-data";

const now = new Date("2026-12-03T12:00:00Z");
let n = 0;
const room = (over: Partial<NetworkRoom> = {}): NetworkRoom => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  owner_id: "00000000-0000-4000-8000-ffffffffffff",
  name: "Movie night",
  description: "",
  format: "video",
  visibility: "public",
  url: "",
  art: "orbit",
  closed_at: null,
  created_at: "2026-11-01T00:00:00Z",
  fandom_id: null,
  ...over,
});
const rank = (
  rooms: NetworkRoom[],
  over: Parameters<typeof recommendRooms>[1] extends infer O
    ? Partial<O>
    : never = {},
) =>
  recommendRooms(rooms, {
    taste: emptyTaste(),
    live: {},
    locale: "en",
    now,
    ...over,
  });

describe("signals", () => {
  it("reads sites, categories and languages", () => {
    expect(siteOf("https://www.youtube.com/watch?v=1")).toBe("youtube.com");
    expect(siteOf("https://m.twitch.tv/x")).toBe("twitch.tv");
    expect(siteOf("")).toBeNull();
    expect(categoryOf("anime-12")).toBe("anime");
    expect(categoryOf("nope-1")).toBeNull();
    expect(languageOf("Вечер аниме")).toBe("ru");
    expect(languageOf("Anime night")).toBe("en");
    expect(languageOf("2026")).toBeNull();
  });
});

describe("recommendRooms", () => {
  it("only offers open public rooms of other people", () => {
    const mine = room({ owner_id: "me" });
    const closed = room({ closed_at: "2026-12-01T00:00:00Z" });
    const hidden = room({ visibility: "private" });
    const open = room();
    const ids = rank([mine, closed, hidden, open], { userId: "me" }).map(
      (r) => r.room.id,
    );
    expect(ids).toEqual([open.id]);
  });

  it("puts the reader's fandom first and says why", () => {
    const anime = room({ fandom_id: "anime-0" });
    const games = room({ fandom_id: "games-0" });
    const taste = { ...emptyTaste(), fandoms: { "anime-0": 90 } };
    const [first] = rank([games, anime], { taste, fandomName: () => "Naruto" });
    expect(first.room.id).toBe(anime.id);
    expect(first.reason).toEqual({
      key: "recoFandom",
      values: { fandom: "Naruto" },
    });
  });

  it("ranks by friends and people present, and names the reason", () => {
    const quiet = room();
    const busy = room();
    const friends = room();
    const ranked = rank([quiet, busy, friends], {
      live: { [busy.id]: 12, [friends.id]: 2 },
      taste: { ...emptyTaste(), friendsLive: { [friends.id]: 2 } },
    });
    expect(ranked.map((r) => r.room.id)).toEqual([
      friends.id,
      busy.id,
      quiet.id,
    ]);
    expect(ranked[0].reason).toEqual({
      key: "recoFriends",
      values: { n: "2" },
    });
    expect(ranked[1].reason).toEqual({ key: "recoLive", values: { n: "12" } });
  });

  it("prefers rooms in the reader's language", () => {
    const ru = room({ name: "Вечер кино" });
    const en = room({ name: "Movie night" });
    expect(rank([en, ru], { locale: "ru" })[0].room.id).toBe(ru.id);
    expect(rank([ru, en], { locale: "en" })[0].room.id).toBe(en.id);
  });

  it("mixes fandoms instead of filling the list with one", () => {
    const a = [1, 2, 3].map(() => room({ fandom_id: "anime-0" }));
    const g = room({ fandom_id: "games-0" });
    const taste = {
      ...emptyTaste(),
      fandoms: { "anime-0": 100, "games-0": 60 },
    };
    const ids = rank([...a, g], { taste, limit: 3 }).map((r) => r.room.id);
    expect(ids).toContain(g.id);
  });

  it("is stable within a day and works for a new visitor", () => {
    const rooms = [
      room(),
      room(),
      room({ created_at: "2026-12-03T10:00:00Z" }),
    ];
    const first = rank(rooms).map((r) => r.room.id);
    expect(rank(rooms).map((r) => r.room.id)).toEqual(first);
    // The fresh room leads for someone with no history.
    expect(first[0]).toBe(rooms[2].id);
    expect(rank(rooms)[0].reason.key).toBe("recoNew");
  });
});

describe("taste cookie", () => {
  it("counts a room once a day and decays old visits", () => {
    const visit = {
      roomId: "r1",
      fandomId: "anime-0",
      url: "https://youtube.com/x",
      format: "video",
    };
    let record = addVisit(null, visit, now);
    record = addVisit(record, visit, now);
    expect(record.r.r1).toEqual([1, "2026-12-03"]);
    expect(record.f["anime-0"]).toBe(1);
    expect(record.s["youtube.com"]).toBe(1);
    const later = addVisit(
      record,
      { fandomId: "games-0" },
      new Date("2026-12-17T12:00:00Z"),
    );
    expect(later.f["anime-0"]).toBe(0.5);
    expect(later.f["games-0"]).toBe(0.5);
    expect(later.d).toBe("2026-12-17");
  });

  it("keeps the record small", () => {
    let record = null;
    for (let i = 0; i < 60; i++)
      record = addVisit(
        record,
        { roomId: `room-${i}`, fandomId: `anime-${i}` },
        now,
      );
    expect(Object.keys(record!.r)).toHaveLength(24);
    expect(Object.keys(record!.f)).toHaveLength(12);
    expect(encodeURIComponent(JSON.stringify(record)).length).toBeLessThan(
      4096,
    );
  });

  it("drops anything malformed", () => {
    expect(parseTaste("not json")).toBeNull();
    expect(parseTaste('{"v":2,"d":"2026-12-03"}')).toBeNull();
    const parsed = parseTaste(
      JSON.stringify({
        v: 1,
        d: "2026-12-03",
        f: { "anime-0": 2, "<script>": 1, x: -1 },
        s: {},
        o: {},
        r: { a: [1, "bad"], b: [2, "2026-12-01"] },
      }),
    );
    expect(parsed?.f).toEqual({ "anime-0": 2 });
    expect(parsed?.r).toEqual({ b: [2, "2026-12-01"] });
    // The browser's encoded form reads the same.
    expect(parseTaste(encodeURIComponent(JSON.stringify(parsed)))).toEqual(
      parsed,
    );
  });

  it("feeds the ranking through mergeTaste", () => {
    const record = addVisit(null, { roomId: "r", fandomId: "anime-0" }, now);
    const taste = mergeTaste(null, tasteSignals(record));
    expect(taste.fandoms["anime-0"]).toBe(5);
    expect(taste.rooms.r.minutes).toBe(5);
  });
});
