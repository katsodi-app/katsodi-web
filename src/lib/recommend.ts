/**
 * Room recommendations ("For you"), one algorithm for the website and the
 * apps (which get the result from /api/native/v1/recommendations).
 *
 * Each open room the reader can see gets a score from weighted signals,
 * each scaled to 0..1:
 *   fandom    time spent in rooms of that fandom (decayed by age), or following it
 *   category  time in the fandom's category (cinema, anime, games...)
 *   site      time in rooms playing from the same site (youtube.com, twitch.tv...)
 *   format    share of time in video or music rooms
 *   language  the room's name is in the reader's language
 *   friends   friends in the room right now
 *   live      people in the room right now
 *   fresh     opened in the last three days
 *   familiar  rooms the reader spent time in before
 * plus a small daily variation, so the list moves from day to day. Then a
 * diverse top list is picked: each further room of the same fandom or site
 * costs a little. Without any history (a new visitor) the live, fresh and
 * language signals still rank the rooms.
 *
 * Signals come from the account (recommendation_signals, migration 2900)
 * and, with the visitor's consent, from the `katsodi_taste` cookie
 * (src/lib/taste.ts) that remembers rooms and fandoms opened on this device.
 */
import type { NetworkRoom } from "@/lib/server/network-data";
import { categories, type Category } from "@/lib/fandoms";

export type Taste = {
  /** Weight per fandom id (minutes, decayed). */
  fandoms: Record<string, number>;
  /** Weight per site host ("youtube.com"). */
  sites: Record<string, number>;
  /** Weight per room format ("video", "music"). */
  formats: Record<string, number>;
  /** Rooms the reader spent time in: minutes and the last day (YYYY-MM-DD). */
  rooms: Record<string, { minutes: number; last?: string }>;
  followed: string[];
  /** Friends in each room right now. */
  friendsLive: Record<string, number>;
};

export const emptyTaste = (): Taste => ({
  fandoms: {},
  sites: {},
  formats: {},
  rooms: {},
  followed: [],
  friendsLive: {},
});

export type ReasonKey =
  | "recoFandom"
  | "recoCategory"
  | "recoSite"
  | "recoFriends"
  | "recoLive"
  | "recoNew"
  | "recoBack"
  | "recoPopular";
export type Recommendation = {
  room: NetworkRoom;
  score: number;
  /** Why it is shown: a string key and its values ({fandom}, {site}, {n}). */
  reason: { key: ReasonKey; values: Record<string, string> };
};

export const WEIGHTS = {
  fandom: 0.28,
  category: 0.1,
  site: 0.08,
  format: 0.06,
  language: 0.06,
  friends: 0.2,
  live: 0.12,
  fresh: 0.05,
  familiar: 0.05,
} as const;
type Signal = keyof typeof WEIGHTS;

const FRESH_HOURS = 72;
const JITTER = 0.02;
const SAME_FANDOM_COST = 0.12;
const SAME_SITE_COST = 0.04;

/** The site behind a link, without "www." or "m." (as private.url_host). */
export function siteOf(url: string): string | null {
  const match = /^https?:\/\/(?:www\.|m\.)?([^/:?#]+)/i.exec(url || "");
  return match ? match[1].toLowerCase() : null;
}

/** The catalogue category of a fandom id ("anime-12" → "anime"). */
export function categoryOf(
  fandomId: string | null | undefined,
): Category | null {
  const prefix = (fandomId || "").split("-")[0] as Category;
  return categories.includes(prefix) ? prefix : null;
}

/** "ru" for Cyrillic text, "en" for Latin only, null without letters. */
export function languageOf(text: string): "ru" | "en" | null {
  if (/[А-Яа-яЁё]/.test(text)) return "ru";
  if (/[A-Za-z]/.test(text)) return "en";
  return null;
}

const max = (values: number[]) => values.reduce((m, v) => (v > m ? v : m), 0);

/** A stable number in [0, 1) for a room and a day: the daily variation. */
function daily(id: string, day: string) {
  let h = 2166136261;
  for (const ch of id + day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Account and cookie signals together (the cookie counts a visit as five minutes). */
export function mergeTaste(
  account: Taste | null,
  cookie: Partial<Taste> | null,
): Taste {
  const out = account ? structuredClone(account) : emptyTaste();
  if (!cookie) return out;
  const add = (
    into: Record<string, number>,
    from?: Record<string, number>,
    scale = 5,
  ) => {
    for (const [k, v] of Object.entries(from || {}))
      if (Number.isFinite(v) && v > 0) into[k] = (into[k] || 0) + v * scale;
  };
  add(out.fandoms, cookie.fandoms);
  add(out.sites, cookie.sites);
  add(out.formats, cookie.formats);
  for (const [id, r] of Object.entries(cookie.rooms || {}))
    if (!out.rooms[id] && r && Number.isFinite(r.minutes))
      out.rooms[id] = { minutes: r.minutes * 5, last: r.last };
  for (const id of cookie.followed || [])
    if (!out.followed.includes(id)) out.followed.push(id);
  return out;
}

export function recommendRooms(
  rooms: NetworkRoom[],
  options: {
    taste: Taste;
    /** People in each open public room now (public_room_live). */
    live: Record<string, number>;
    locale: "ru" | "en";
    userId?: string | null;
    now?: Date;
    limit?: number;
    /** Fandom names for the reasons. */
    fandomName?: (id: string) => string | undefined;
  },
): Recommendation[] {
  const { taste, live, locale } = options;
  const now = options.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const candidates = rooms.filter(
    (r) =>
      !r.closed_at &&
      r.visibility === "public" &&
      (!options.userId || r.owner_id !== options.userId),
  );
  const categoryWeights: Record<string, number> = {};
  for (const [id, w] of Object.entries(taste.fandoms)) {
    const category = categoryOf(id);
    if (category)
      categoryWeights[category] = (categoryWeights[category] || 0) + w;
  }
  const followed = new Set(taste.followed);
  const maxFandom = max(Object.values(taste.fandoms));
  const maxCategory = max(Object.values(categoryWeights));
  const maxSite = max(Object.values(taste.sites));
  const formatTotal = Object.values(taste.formats).reduce((a, b) => a + b, 0);
  const maxLive = max(candidates.map((r) => live[r.id] || 0));

  const scored = candidates.map((room) => {
    const fandom = room.fandom_id || null;
    const category = categoryOf(fandom);
    const site = siteOf(room.url);
    const language = languageOf(`${room.name} ${room.description}`);
    const people = live[room.id] || 0;
    const friends = taste.friendsLive[room.id] || 0;
    const hours = (now.getTime() - Date.parse(room.created_at)) / 3_600_000;
    const visited = taste.rooms[room.id]?.minutes || 0;
    const signal: Record<Signal, number> = {
      fandom: fandom
        ? Math.min(
            1,
            (maxFandom ? (taste.fandoms[fandom] || 0) / maxFandom : 0) +
              (followed.has(fandom) ? 0.6 : 0),
          )
        : 0,
      category:
        category && maxCategory
          ? (categoryWeights[category] || 0) / maxCategory
          : 0,
      site: site && maxSite ? (taste.sites[site] || 0) / maxSite : 0,
      format: formatTotal ? (taste.formats[room.format] || 0) / formatTotal : 0,
      language: language === null ? 0.5 : language === locale ? 1 : 0,
      friends: friends ? 1 - 0.5 ** friends : 0,
      live: maxLive ? Math.log1p(people) / Math.log1p(maxLive) : 0,
      fresh: hours >= 0 && hours < FRESH_HOURS ? 1 - hours / FRESH_HOURS : 0,
      familiar: visited
        ? Math.min(1, Math.log1p(visited) / Math.log1p(120))
        : 0,
    };
    const parts = (Object.keys(WEIGHTS) as Signal[]).map(
      (k) => [k, WEIGHTS[k] * signal[k]] as const,
    );
    const score =
      parts.reduce((a, [, v]) => a + v, 0) + JITTER * daily(room.id, day);
    return { room, score, parts, fandom, site, category, people, friends };
  });

  // A diverse top list: each further room of the same fandom or site costs a little.
  const limit = options.limit ?? 12;
  const picked: typeof scored = [];
  const left = [...scored];
  while (picked.length < limit && left.length) {
    let best = 0;
    let bestValue = -Infinity;
    left.forEach((c, i) => {
      const sameFandom = c.fandom
        ? picked.filter((p) => p.fandom === c.fandom).length
        : 0;
      const sameSite = c.site
        ? picked.filter((p) => p.site === c.site).length
        : 0;
      const value =
        c.score - SAME_FANDOM_COST * sameFandom - SAME_SITE_COST * sameSite;
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    });
    picked.push(left.splice(best, 1)[0]);
  }

  return picked.map((c) => ({
    room: c.room,
    score: Math.round(c.score * 1000) / 1000,
    reason: reasonFor(c, options.fandomName),
  }));
}

/** The signal that contributed most, said in words. */
function reasonFor(
  c: {
    parts: readonly (readonly [Signal, number])[];
    fandom: string | null;
    site: string | null;
    category: Category | null;
    people: number;
    friends: number;
  },
  fandomName?: (id: string) => string | undefined,
): Recommendation["reason"] {
  // Language only sorts; it is never the reason shown.
  const [top, value] = [...c.parts]
    .filter(([k]) => k !== "language")
    .sort((a, b) => b[1] - a[1])[0];
  if (value < 0.02) return { key: "recoPopular", values: {} };
  switch (top) {
    case "fandom":
      return {
        key: "recoFandom",
        values: { fandom: (c.fandom && fandomName?.(c.fandom)) || "" },
      };
    case "category":
      return { key: "recoCategory", values: { category: c.category || "" } };
    case "site":
      return { key: "recoSite", values: { site: c.site || "" } };
    case "friends":
      return { key: "recoFriends", values: { n: String(c.friends) } };
    case "live":
      return { key: "recoLive", values: { n: String(c.people) } };
    case "fresh":
      return { key: "recoNew", values: {} };
    case "familiar":
      return { key: "recoBack", values: {} };
    default:
      return { key: "recoPopular", values: {} };
  }
}
