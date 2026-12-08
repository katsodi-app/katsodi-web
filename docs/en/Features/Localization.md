---
title: "Localization"
type: feature
status: local-ready
created: 2026-11-01
updated: 2026-12-08
tags: [katsodi/feature]
---

# Localization

> English · [[docs/Features/Localization|Russian original]]

## Purpose

English, Russian and Polish interface on the website and in every app (Windows, Linux, Android, iOS).

## Users and roles

Any visitor or app user. The choice is stored on the device.

## User journeys

Open the language menu (the flag and chevron in the website header, the Language card in app settings) and pick a language: each has its flag and its own name — 🇺🇸 English, 🇷🇺 Русский, 🇵🇱 Polski — with a check mark on the current one. The choice survives a reload. User-provided titles are not translated.

## Behavior

Every interface string exists in all three languages with the same keys and placeholders. Long texts — legal documents, Wikipedia fandom descriptions, documentation — exist in Russian and English; the Polish interface shows their English version (`contentLocale`) and formats dates in Polish. Room recommendations compare languages by script, so Polish ranks like English. On first launch the apps follow the system language (Russian, Polish, otherwise English).

## Interface and states

The language menu is a flag button with a chevron and a dropdown list with flags, names and a check mark; on the website it works with ↑/↓, Esc and Tab. Flags are [[docs/en/Features/Apple Emoji]] images, so they show on Windows too, where the system font draws no flags.

## Implementation

Website: `web/src/lib/i18n.ts` (`Locale`, `locales`, `languages`, `isLocale`, `contentLocale`), `LanguagePicker`, `WorkspaceProvider`. The apps receive the `native` section through `npm run native:export` (`strings.json` with ru, en and pl tables; Polish lines in the Linux `.desktop` file and AppStream data). Desktop: `Strings`, `Preferences`, `qml/controls/LanguagePicker.qml`; Android: `Language` (code, flag, name), `LanguagePicker`; iOS: `Language` and Polish plural forms (`Plural`).

## Data and access

`katsodi.locale` in the browser and the app settings; `document.lang` follows the choice. The server stores no language.

## Security and privacy

LocalStorage does not protect data from other users of the same browser profile. User-provided text is escaped.

## Acceptance criteria

All three tables match in keys and placeholders (checked by `native:export` and the website, desktop, Android and iOS unit tests); choosing Polish switches the interface, legal texts stay English with Polish labels.

## Limitations and next steps

Legal documents, fandom descriptions and documentation are not translated into Polish. The choice does not sync across devices.

## Related notes

- [[docs/en/Home]]
- [[docs/en/Architecture]]
- [[docs/en/Roadmap]]
- [[docs/en/Features/Apple Emoji]]
