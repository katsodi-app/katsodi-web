import { describe, expect, it } from "vitest";
import {
  countdownLeft,
  countdownStep,
  newerMoments,
  type RoomMoments,
} from "../../src/lib/room-moments";

const moments = (now: string, starts?: string): RoomMoments => ({
  now,
  ready: [],
  countdown: starts
    ? {
        id: "10000000-0000-4000-8000-000000000001",
        starts_at: starts,
        started_by: null,
      }
    : null,
  reactions: [],
});

describe("room moments", () => {
  it("counts to the server's time, whatever this device's clock says", () => {
    const at = moments("2020-01-01T00:00:00Z", "2020-01-01T00:00:04.500Z");
    expect(countdownLeft(at, 0)).toBe(4500);
    expect(countdownLeft(at, 2000)).toBe(2500);
    expect(countdownLeft(moments("2020-01-01T00:00:00Z"), 0)).toBeNull();
  });
  it("shows get ready, 3, 2, 1, go and then nothing", () => {
    expect(
      [4500, 3001, 3000, 2000, 1500, 1, 0, -1199, -1200, null].map(
        countdownStep,
      ),
    ).toEqual(["ready", "ready", 3, 2, 2, 1, "go", "go", null, null]);
  });
  it("keeps the later reading when answers arrive out of order", () => {
    const early = moments("2026-01-01T00:00:00Z"),
      late = moments("2026-01-01T00:00:01Z");
    expect(newerMoments(late, early)).toBe(late);
    expect(newerMoments(early, late)).toBe(late);
    expect(newerMoments(early, undefined)).toBe(early);
  });
});
