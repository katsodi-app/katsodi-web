/**
 * Emoji in text, for drawing them with the bundled Apple artwork
 * (public/emoji/apple, built by scripts/prepare-apple-emoji.mjs).
 */

/** The image name of an emoji: code points in hex, without U+FE0F. */
export function emojiKey(emoji: string): string {
  const points: string[] = [];
  for (const char of emoji) {
    const point = char.codePointAt(0)!;
    if (point !== 0xfe0f) points.push(point.toString(16));
  }
  return points.join("-");
}

/** One emoji: flags, keycaps, skin tones and ZWJ sequences included. */
const fallbackPattern =
  "\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|" +
  "\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?" +
  "(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?)*";

function emojiPattern(): RegExp {
  try {
    // Unicode sets (the v flag) know the exact recommended sequences.
    return new RegExp("\\p{RGI_Emoji}", "gv");
  } catch {
    return new RegExp(fallbackPattern, "gu");
  }
}
const pattern = emojiPattern();

export type TextPart = { text: string; emoji: boolean };

/** Splits text into plain runs and single emoji, in order. */
export function splitEmoji(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  pattern.lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    // A lone symbol with text presentation (©, ↔, a bare ❤) stays text,
    // as it would in any text field.
    if ([...match[0]].length === 1 && !/\p{Emoji_Presentation}/u.test(match[0]))
      continue;
    if (at > last) parts.push({ text: text.slice(last, at), emoji: false });
    parts.push({ text: match[0], emoji: true });
    last = at + match[0].length;
  }
  if (last < text.length || !parts.length)
    parts.push({ text: text.slice(last), emoji: false });
  return parts;
}
