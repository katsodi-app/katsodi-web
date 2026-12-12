import { describe, expect, it } from "vitest";
import { lineAt, shiftLabel } from "../../src/components/room-lyrics";

describe("room lyrics", () => {
  const lines = [
    { time: 1, text: "a" },
    { time: 4, text: "b" },
    { time: 9, text: "c" },
  ];
  it("finds the line being sung (a quarter second early)", () => {
    expect(lineAt(lines, 0)).toBe(-1);
    expect(lineAt(lines, 0.8)).toBe(0);
    expect(lineAt(lines, 5)).toBe(1);
    expect(lineAt(lines, 60)).toBe(2);
    expect(lineAt([], 10)).toBe(-1);
  });
  it("labels the offset with its sign", () => {
    expect(shiftLabel(0)).toBe("0.0 s");
    expect(shiftLabel(0.5)).toBe("+0.5 s");
    expect(shiftLabel(-1)).toBe("−1.0 s");
  });
});
