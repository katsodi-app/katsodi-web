import { afterEach, describe, expect, it, vi } from "vitest";
import {
  seconds,
  setSyncLog,
  syncLog,
  syncLogEnabled,
  syncLogSample,
  syncLogText,
} from "@/lib/sync-log";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe("sync log", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("writes nothing while off, and UTC-stamped lines while on", () => {
    vi.stubGlobal("window", { localStorage: storage() });
    syncLog("hidden", 0);
    expect(syncLogEnabled()).toBe(false);
    setSyncLog(true);
    syncLog("room playing at 12.00", Date.UTC(2026, 11, 9, 22, 0, 0, 5));
    const text = syncLogText("header");
    expect(text).not.toContain("hidden");
    expect(text.startsWith("header\n")).toBe(true);
    expect(text).toContain("2026-12-09T22:00:00.005Z room playing at 12.00");
    setSyncLog(false);
    syncLog("after off", 1);
    expect(syncLogText("h")).not.toContain("after off");
  });

  it("samples the player at most twice a second", () => {
    vi.stubGlobal("window", { localStorage: storage() });
    setSyncLog(true);
    const line = vi.fn(() => "player");
    syncLogSample(line, 10_000);
    syncLogSample(line, 10_200);
    syncLogSample(line, 10_600);
    expect(line).toHaveBeenCalledTimes(2);
  });

  it("is off when storage is refused", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
      },
    });
    expect(syncLogEnabled()).toBe(false);
  });

  it("formats seconds", () => {
    expect(seconds(1.234)).toBe("1.23");
    expect(seconds(null)).toBe("-");
    expect(seconds(Number.NaN)).toBe("-");
  });
});
