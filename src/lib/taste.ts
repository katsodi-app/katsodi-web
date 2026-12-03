/**
 * The `katsodi_taste` cookie: rooms and fandoms opened on this device, for
 * "For you" recommendations (src/lib/recommend.ts). Set only after the
 * visitor allows personalization in the cookie banner (src/lib/consent.ts);
 * turning it off deletes it. Nothing in it names a person: room and fandom
 * ids, site hosts and counts, halved every 14 days and capped in size.
 *
 * The apps keep the same record on the device and send it with
 * GET /api/native/v1/recommendations?taste=… (parseTaste reads both).
 */
import { consentKey, consentVersion } from "./consent-bootstrap";
import { siteOf, type Taste } from "./recommend";

export const tasteCookie = "katsodi_taste";
const MAX_AGE_DAYS = 180;
const HALF_LIFE_DAYS = 14;
const LIMITS = { f: 12, s: 8, o: 2, r: 24 } as const;

/** Compact on purpose: it travels with every request. */
export type TasteRecord = {
  v: 1;
  /** The day counts were last decayed (YYYY-MM-DD). */
  d: string;
  f: Record<string, number>;
  s: Record<string, number>;
  o: Record<string, number>;
  /** Room id → [visits, last day]. */
  r: Record<string, [number, string]>;
};

const ID = /^[A-Za-z0-9._:-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const count = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v < 10000;

function counts(value: unknown, limit: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [k, v] of Object.entries(value).slice(0, limit * 2))
    if (ID.test(k) && count(v)) out[k] = v as number;
  return out;
}

/** Reads a cookie or app value; anything malformed is dropped, never trusted. */
export function parseTaste(raw: string | null | undefined): TasteRecord | null {
  if (!raw || raw.length > 4096) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw.startsWith("%7B") ? decodeURIComponent(raw) : raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1 || typeof v.d !== "string" || !DAY.test(v.d)) return null;
  const rooms: TasteRecord["r"] = {};
  if (v.r && typeof v.r === "object" && !Array.isArray(v.r))
    for (const [id, entry] of Object.entries(v.r).slice(0, LIMITS.r * 2))
      if (
        ID.test(id) &&
        Array.isArray(entry) &&
        count(entry[0]) &&
        typeof entry[1] === "string" &&
        DAY.test(entry[1])
      )
        rooms[id] = [entry[0], entry[1]];
  return {
    v: 1,
    d: v.d,
    f: counts(v.f, LIMITS.f),
    s: counts(v.s, LIMITS.s),
    o: counts(v.o, LIMITS.o),
    r: rooms,
  };
}

/** The record as recommendation signals (mergeTaste counts a visit as five minutes). */
export function tasteSignals(
  record: TasteRecord | null,
): Partial<Taste> | null {
  if (!record) return null;
  return {
    fandoms: record.f,
    sites: record.s,
    formats: record.o,
    rooms: Object.fromEntries(
      Object.entries(record.r).map(([id, [visits, last]]) => [
        id,
        { minutes: visits, last },
      ]),
    ),
  };
}

const today = (now: Date) => now.toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100) / 100;

/** Keeps the biggest `limit` entries and drops ones that faded out. */
function top<T>(
  entries: [string, T][],
  weight: (v: T) => number,
  limit: number,
) {
  return Object.fromEntries(
    entries
      .filter(([, v]) => weight(v) >= 0.05)
      .sort((a, b) => weight(b[1]) - weight(a[1]))
      .slice(0, limit),
  );
}

/**
 * Adds one visit to a record (a new one when null) and returns it: a room
 * counts once a day, a fandom page half as much as a room.
 */
export function addVisit(
  record: TasteRecord | null,
  visit: {
    roomId?: string;
    fandomId?: string | null;
    url?: string;
    format?: string;
  },
  now = new Date(),
): TasteRecord {
  const day = today(now);
  const base: TasteRecord = record
    ? structuredClone(record)
    : { v: 1, d: day, f: {}, s: {}, o: {}, r: {} };
  // Decay everything to today first.
  const days = Math.max(0, (Date.parse(day) - Date.parse(base.d)) / 86_400_000);
  if (days > 0) {
    const k = 0.5 ** (days / HALF_LIFE_DAYS);
    for (const map of [base.f, base.s, base.o])
      for (const key of Object.keys(map)) map[key] = round(map[key] * k);
    for (const [id, [visits, last]] of Object.entries(base.r))
      base.r[id] = [round(visits * k), last];
    base.d = day;
  }
  if (visit.roomId && ID.test(visit.roomId)) {
    if (base.r[visit.roomId]?.[1] === day) return base;
    base.r[visit.roomId] = [round((base.r[visit.roomId]?.[0] || 0) + 1), day];
  }
  const weight = visit.roomId ? 1 : 0.5;
  const bump = (
    map: Record<string, number>,
    key: string | null | undefined,
  ) => {
    if (key && ID.test(key)) map[key] = round((map[key] || 0) + weight);
  };
  bump(base.f, visit.fandomId);
  bump(base.s, visit.url ? siteOf(visit.url) : null);
  if (visit.roomId) bump(base.o, visit.format);
  base.f = top(Object.entries(base.f), (v) => v, LIMITS.f);
  base.s = top(Object.entries(base.s), (v) => v, LIMITS.s);
  base.o = top(Object.entries(base.o), (v) => v, LIMITS.o);
  base.r = top(Object.entries(base.r), (v) => v[0], LIMITS.r);
  return base;
}

/** True only when this browser's stored consent allows personalization. */
function allowed() {
  try {
    const c = JSON.parse(localStorage.getItem(consentKey) || "null");
    return c?.v === consentVersion && c.personalization === true;
  } catch {
    return false;
  }
}

function readCookie(): string | null {
  const prefix = `${tasteCookie}=`;
  const found = document.cookie.split("; ").find((c) => c.startsWith(prefix));
  return found ? decodeURIComponent(found.slice(prefix.length)) : null;
}

/** Records a visit in the browser cookie, only with consent. */
export function recordVisit(visit: Parameters<typeof addVisit>[1]) {
  if (typeof document === "undefined" || !allowed()) return;
  try {
    const next = addVisit(parseTaste(readCookie()), visit);
    document.cookie = `${tasteCookie}=${encodeURIComponent(JSON.stringify(next))}; Max-Age=${MAX_AGE_DAYS * 86400}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {
    // Cookies blocked: recommendations work without it.
  }
}

export function clearTaste() {
  if (typeof document === "undefined") return;
  document.cookie = `${tasteCookie}=; Max-Age=0; Path=/; SameSite=Lax`;
}
