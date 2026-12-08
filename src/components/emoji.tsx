"use client";
import { useState, type ReactNode } from "react";
import { emojiKey, splitEmoji } from "@/lib/emoji";

/**
 * One emoji drawn with the Apple artwork in public/emoji/apple, so flags and
 * new emoji look the same on Windows, Linux and Android. Falls back to the
 * system glyph when no image exists for the sequence. `eager` is for glyphs
 * in the header (the language picker's flag): they are the first images on
 * every page, and a lazy one there delays the page's first paint.
 */
export function Emoji({
  char,
  label,
  eager = false,
}: {
  char: string;
  label?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span aria-label={label}>{char}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Tiny static glyphs; the image optimiser would only add requests.
    <img
      className="emoji"
      src={`/emoji/apple/${emojiKey(char)}.webp`}
      alt={label ?? char}
      draggable={false}
      // The artwork is 48 px; CSS sizes it to the text. The attributes only
      // reserve its square so nothing shifts while it loads.
      width={48}
      height={48}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

/** Plain text with every emoji in it drawn by {@link Emoji}. */
export function EmojiText({ text }: { text: string }): ReactNode {
  const parts = splitEmoji(text);
  if (parts.length === 1 && !parts[0].emoji) return text;
  return parts.map((part, index) =>
    part.emoji ? <Emoji key={index} char={part.text} /> : part.text,
  );
}
