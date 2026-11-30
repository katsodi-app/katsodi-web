/**
 * The image formats uploads may be, recognised by their first bytes before
 * any decoder sees them. sharp/libvips would otherwise parse the header of
 * every format it knows (HEIF, SVG, TIFF…) just to report what it is, so a
 * crafted file of another format reaches those parsers even though it is
 * refused afterwards.
 */
export type ImageSignature = "jpeg" | "png" | "webp";

export function imageSignature(input: Uint8Array): ImageSignature | null {
  if (input.length >= 3 && input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff)
    return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (input.length >= 8 && png.every((byte, i) => input[i] === byte))
    return "png";
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...input.subarray(from, to));
  if (input.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP")
    return "webp";
  return null;
}
