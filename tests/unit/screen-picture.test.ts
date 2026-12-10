import { describe, expect, it } from "vitest";
import {
  ambient,
  barsCrop,
  CropTracker,
  FULL,
  readFrame,
  screenDevice,
  STEADY_SAMPLES,
} from "@/lib/screen-picture";

/** An RGBA frame, black except a colored box [x0,x1)×[y0,y1). */
const frame = (
  width: number,
  height: number,
  box: [number, number, number, number],
  color: [number, number, number] = [200, 100, 50],
) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = box[1]; y < box[3]; y++)
    for (let x = box[0]; x < box[2]; x++) {
      const i = (y * width + x) * 4;
      data.set([...color, 255], i);
    }
  return data;
};

describe("screen picture", () => {
  it("finds an upright phone screen inside a sideways frame", () => {
    const reading = readFrame(frame(100, 50, [40, 0, 60, 50]), 100, 50);
    const crop = barsCrop(reading, 100, 50)!;
    expect(crop.x).toBeCloseTo(0.405);
    expect(crop.w).toBeCloseTo(0.19);
    expect(crop.h).toBe(1);
    expect(reading.colors![1]).toEqual([200, 100, 50]);
  });

  it("leaves a dark scene at one edge alone", () => {
    const reading = readFrame(frame(100, 50, [30, 0, 100, 50]), 100, 50);
    expect(barsCrop(reading, 100, 50)).toEqual(FULL);
  });

  it("changes nothing for an all-dark frame", () => {
    const reading = readFrame(frame(10, 10, [0, 0, 0, 0]), 10, 10);
    expect(barsCrop(reading, 10, 10)).toBeNull();
  });

  it("cuts after steady readings and widens at once", () => {
    const tracker = new CropTracker();
    const cut = { x: 0.4, y: 0, w: 0.2, h: 1 };
    for (let i = 1; i < STEADY_SAMPLES; i++)
      expect(tracker.push(cut)).toEqual(FULL);
    expect(tracker.push(cut)).toEqual(cut);
    expect(tracker.push(null)).toEqual(cut);
    expect(tracker.push(FULL)).toEqual(FULL);
  });

  it("frames phones and monitors", () => {
    expect(screenDevice("demo-phone", 2)).toBe("phone");
    expect(screenDevice("demo", 9 / 19.5)).toBe("phone");
    expect(screenDevice("demo", 16 / 9)).toBe("monitor");
    expect(screenDevice(undefined, 0)).toBe("monitor");
  });

  it("lifts dark colors for the glow", () => {
    expect(ambient([0, 0, 0])).toBe("28 28 28");
    expect(ambient([255, 255, 255])).toBe("245 245 245");
  });
});
