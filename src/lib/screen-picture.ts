/**
 * What a shared screen's frames look like, read from a small copy of the
 * picture: where the picture really is inside the frame (a phone that
 * sends sideways frames while held upright puts black bars around its
 * screen), and the colors at its left, middle and right for the stage's
 * ambient light. Pure functions; demo-stage samples the video and keeps
 * the results.
 */

export type Rgb = [number, number, number];
/** A part of the frame, as fractions of its width and height. */
export type Crop = { x: number; y: number; w: number; h: number };

export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** A pixel this dark (every channel) is a bar, not picture: video coding keeps true black near 0. */
const BAR_LEVEL = 10;
/** Bars thinner than this part of a side are left in place. */
const MIN_BAR = 0.04;
/** The two bars of a pair may differ by this much (sampling and coding). */
const SYMMETRY = 0.03;
/** Samples in a row with the same bars before the picture is cut to them. */
export const STEADY_SAMPLES = 3;

export type FrameReading = {
  /** The picture's box in sample pixels, or null when the frame is all dark. */
  box: { left: number; top: number; right: number; bottom: number } | null;
  /** Average colors of the picture's left, middle and right thirds. */
  colors: [Rgb, Rgb, Rgb] | null;
};

/** Reads one RGBA sample of [width]×[height] pixels. */
export function readFrame(
  data: ArrayLike<number>,
  width: number,
  height: number,
): FrameReading {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (
        data[i] > BAR_LEVEL ||
        data[i + 1] > BAR_LEVEL ||
        data[i + 2] > BAR_LEVEL
      ) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return { box: null, colors: null };
  const box = { left, top, right: right + 1, bottom: bottom + 1 };
  const span = box.right - box.left;
  const thirds: Rgb[] = [0, 1, 2].map((part) => {
    const from = box.left + Math.floor((span * part) / 3);
    const to = Math.max(
      from + 1,
      box.left + Math.floor((span * (part + 1)) / 3),
    );
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = box.top; y < box.bottom; y++) {
      for (let x = from; x < to; x++) {
        const i = (y * width + x) * 4;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        n++;
      }
    }
    return n
      ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
      : [0, 0, 0];
  });
  return { box, colors: thirds as [Rgb, Rgb, Rgb] };
}

/**
 * The part of the frame to show for one reading: the bars are cut only
 * when they are even on both sides (bars around a picture, not a dark
 * scene at one edge) and wide enough to matter.
 */
export function barsCrop(
  reading: FrameReading,
  width: number,
  height: number,
): Crop | null {
  const box = reading.box;
  if (!box) return null;
  // Half a sample pixel inside the picture: the sample's edge pixel is
  // part bar, and a sliver of bar would show as a dark line.
  const leftBar = (box.left + 0.5) / width;
  const rightBar = (width - box.right + 0.5) / width;
  const topBar = (box.top + 0.5) / height;
  const bottomBar = (height - box.bottom + 0.5) / height;
  const sides =
    Math.min(leftBar, rightBar) >= MIN_BAR &&
    Math.abs(leftBar - rightBar) <= SYMMETRY;
  const ends =
    Math.min(topBar, bottomBar) >= MIN_BAR &&
    Math.abs(topBar - bottomBar) <= SYMMETRY;
  if (!sides && !ends) return FULL;
  return {
    x: sides ? leftBar : 0,
    w: sides ? 1 - leftBar - rightBar : 1,
    y: ends ? topBar : 0,
    h: ends ? 1 - topBar - bottomBar : 1,
  };
}

const close = (a: Crop, b: Crop) =>
  Math.abs(a.x - b.x) <= SYMMETRY &&
  Math.abs(a.y - b.y) <= SYMMETRY &&
  Math.abs(a.w - b.w) <= SYMMETRY &&
  Math.abs(a.h - b.h) <= SYMMETRY;

/**
 * Keeps the shown part steady: a cut is taken after [STEADY_SAMPLES]
 * readings agree; picture inside the cut-off bars brings the whole frame
 * back at once; an all-dark frame changes nothing.
 */
export class CropTracker {
  private shown: Crop = FULL;
  private candidate: Crop | null = null;
  private count = 0;

  get current(): Crop {
    return this.shown;
  }

  push(next: Crop | null): Crop {
    if (!next) return this.shown;
    const widens =
      next.x < this.shown.x - SYMMETRY ||
      next.y < this.shown.y - SYMMETRY ||
      next.x + next.w > this.shown.x + this.shown.w + SYMMETRY ||
      next.y + next.h > this.shown.y + this.shown.h + SYMMETRY;
    if (widens && close(next, FULL)) {
      this.shown = FULL;
      this.candidate = null;
      this.count = 0;
      return this.shown;
    }
    if (close(next, this.shown)) {
      this.candidate = null;
      this.count = 0;
      return this.shown;
    }
    if (this.candidate && close(next, this.candidate)) this.count++;
    else {
      this.candidate = next;
      this.count = 1;
    }
    if (this.count >= STEADY_SAMPLES || widens) {
      this.shown = next;
      this.candidate = null;
      this.count = 0;
    }
    return this.shown;
  }

  reset() {
    this.shown = FULL;
    this.candidate = null;
    this.count = 0;
  }
}

/** Which frame the picture gets: a phone (named so by the app, or upright) or a monitor. */
export function screenDevice(
  trackName: string | undefined,
  aspect: number,
): "phone" | "monitor" {
  if (trackName === "demo-phone") return "phone";
  return aspect > 0 && aspect < 0.85 ? "phone" : "monitor";
}

/** A color for CSS, a little brighter and calmer than the picture's average so dark scenes still glow. */
export function ambient([r, g, b]: Rgb): string {
  const lift = (v: number) => Math.round(Math.min(255, v * 0.85 + 28));
  return `${lift(r)} ${lift(g)} ${lift(b)}`;
}
