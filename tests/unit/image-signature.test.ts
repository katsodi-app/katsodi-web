import { describe, expect, it } from "vitest";
import { imageSignature } from "@/lib/server/image-signature";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((v) =>
      typeof v === "string" ? [...v].map((c) => c.charCodeAt(0)) : [v],
    ),
  );

describe("imageSignature", () => {
  it("recognises the upload formats by their first bytes", () => {
    expect(imageSignature(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpeg");
    expect(
      imageSignature(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0)),
    ).toBe("png");
    expect(imageSignature(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe("webp");
  });

  it("refuses other formats before any decoder sees them", () => {
    expect(imageSignature(bytes("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(imageSignature(bytes(0, 0, 0, 0x18, "ftypheic"))).toBeNull();
    expect(imageSignature(bytes("II*", 0))).toBeNull();
    expect(imageSignature(bytes("RIFF", 0, 0, 0, 0, "WAVE"))).toBeNull();
    expect(imageSignature(new Uint8Array())).toBeNull();
  });
});
