/**
 * The sync diagnostic log (Settings → sync log), the website's side of the
 * apps' SyncLog: while it is on, the room player writes where the room is,
 * where the player is and every action it takes, so two devices' logs show
 * who pulled whom. Lines stay in this tab's memory (the last MAX_LINES);
 * only the on/off choice is kept in localStorage. No room, link or person is
 * written. Times are UTC, so logs of two devices line up.
 */
export const SYNC_LOG_KEY = "katsodi.syncLog";
const MAX_LINES = 1500;
const SAMPLE_MS = 500;

const lines: string[] = [];
let lastSample = 0;
const listeners = new Set<() => void>();

export function syncLogEnabled(): boolean {
  try {
    return window.localStorage.getItem(SYNC_LOG_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSyncLog(on: boolean) {
  try {
    if (on) window.localStorage.setItem(SYNC_LOG_KEY, "1");
    else window.localStorage.removeItem(SYNC_LOG_KEY);
  } catch {
    // Storage refused: the choice is not kept.
  }
  if (on) syncLog("log on");
  listeners.forEach((listener) => listener());
}

export function subscribeSyncLog(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const seconds = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : "-";

export function syncLog(line: string, now = Date.now()) {
  if (!syncLogEnabled()) return;
  lines.push(`${new Date(now).toISOString()} ${line}`);
  if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
}

/** A player sample, written at most every half second. */
export function syncLogSample(line: () => string, now = Date.now()) {
  if (now - lastSample < SAMPLE_MS || !syncLogEnabled()) return;
  lastSample = now;
  syncLog(line(), now);
}

export function syncLogText(header: string) {
  return [header, ...lines].join("\n");
}
