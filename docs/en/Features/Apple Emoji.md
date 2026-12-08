---
title: "Apple Emoji"
type: feature
status: local-ready
created: 2026-12-08
updated: 2026-12-08
tags: [katsodi/feature]
---

# Apple Emoji

> English · [[docs/Features/Apple Emoji|Russian original]]

## Purpose

Emoji look the same everywhere, in the iOS style: on the website and in the Windows, Linux and Android apps. System fonts draw them differently, and Windows shows no flags at all (🇵🇱 becomes "PL").

## Users and roles

Every visitor and app user. There is no setting: emoji are always Apple-style.

## User journeys

Chat messages, display names, room titles, the 🤖 bot mark and the flags in the language menu ([[docs/en/Features/Localization]]) show emoji as Apple images. The iOS app uses the system font.

## Behavior

Only emoji with an image become pictures: flags, skin tones, ZWJ sequences and keycaps (1️⃣) are one image each. Lone symbols with text presentation (©, ↔, ❤ without U+FE0F) stay text. When there is no image or it fails to load, the system glyph shows. Hidden spoilers on Android cover emoji with dots.

## Interface and states

An emoji sits in the line of text at about 1.2 line height; its alternative text is the character itself, so copying and screen readers still get the emoji.

## Implementation

`web/scripts/prepare-apple-emoji.mjs` turns the 64-pixel images of emoji-datasource-apple 16.0.0 into 3,787 48 px WebP files (about 5.6 MB) in `web/public/emoji/apple`; a file is named by its code points in hex joined by "-", without U+FE0F. Website: `src/lib/emoji.ts` (`\p{RGI_Emoji}` with the v flag, an Extended_Pictographic fallback), the `Emoji` and `EmojiText` components. Desktop: `EmojiText` (C++, longest match against the file list) puts `<img>` into StyledText; CMake copies the set to `artwork/emoji`. Android: `EmojiSplit` and `AppleEmoji`, Compose inline images from assets/emoji. The public repositories get a copy of the set (`resources/emoji`, `shared-resources/emoji`).

## Data and access

Static files from the website's own origin; no network or third-party CDN is needed.

## Security and privacy

User text is still escaped before images are inserted (desktop: `escaped()`, then `Emoji.styled`). The images are Apple Inc. artwork, not covered by the MIT licence of the code or of emoji-data; the project owner accepted the risk of using them (`NOTICE.txt` beside the set, `Apple-Emoji-NOTICE.txt` in the apps' licences).

## Acceptance criteria

Website, desktop and Android unit tests check the splitting (flags, skin tones, ZWJ, keycaps, ©) and that images exist for 🤖, 🔥, ⚠️, ❤️ and the language flags.

## Limitations and next steps

The message input shows system emoji. The set matches Emoji 16.0; newer emoji show in the system font until the package is updated.

## Related notes

- [[docs/en/Home]]
- [[docs/en/Features/Localization]]
- [[docs/en/Architecture]]
