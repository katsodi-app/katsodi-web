---
title: "Accounts in the apps and downloads"
type: feature
status: implemented
created: 2026-12-07
updated: 2026-12-07
tags: [katsodi/feature, katsodi/native, katsodi/auth]
---

# Accounts in the apps and downloads

> English · [[docs/Features/App Accounts and Downloads|Russian original]]

## Why it exists

Sign-up and password reset live in one place, the website, which already has e-mail confirmation, consent to the terms and abuse protection. The apps do not repeat those forms; they send people to the website. The katsodi.watch/overview page says plainly that Katsodi exists on the web, for Windows, Linux and Android, and links the downloads.

## Users and roles

Guests without an account and people who forgot their password, in every app. Visitors of the overview choosing how to open Katsodi.

## User scenarios

- On an app's sign-in screen, Create an account opens katsodi.watch/signup in the browser. After signing up, the person comes back to the app and signs in.
- Forgot password? opens katsodi.watch/forgot-password; the new password is set on the website, and signing in happens in the app again.
- On the overview: Download for Windows downloads the installer; Linux and Android (APK) open the newest GitHub release page. Next to them: No iOS version yet.

## Behaviour rules

- An app never takes a registration or resets a password itself; it only opens the website address in the external browser.
- A hint under the buttons says the browser will open and that the person should come back afterwards.
- Wherever open source is mentioned, the website, Windows, Linux and Android repositories are listed; iOS is not promised.

## Interface and states

- Windows and Linux (QML): `SignInScreen.qml`, a hint and two quiet buttons under Sign in.
- Android (Compose): `SignInScreen.kt`, the same hint and two text buttons.
- iOS (SwiftUI): `AccountSheet.swift`, the same strings.
- Website: an Apps row with Linux and Android (APK) under the overview's main buttons; the open-source block lists the repositories.

## Technical implementation

- The `signUpOnWebsite`, `forgotPasswordOnWebsite` and `signInWebsiteHint` strings in the `native` section of `web/src/lib/i18n.ts`; the apps get them through `npm run native:export`.
- Download addresses are `appDownloads` in `web/src/lib/public-links.ts`. Windows links straight to the newest release's `Katsodi-Setup.exe`; Linux and Android link to the newest release page (a working page, not a 404, before the first release).
- Android releases are built by `android/.github/workflows/release.yml` on a `v*` tag, with the signing key from repository secrets.

## Data and access

Stores no data. The apps open fixed katsodi.watch addresses only.

## Security and privacy

The password for sign-up and reset is typed on the website only. The apps do not embed the sign-in page and never see those details.

## Acceptance criteria

- The Windows sign-in buttons are visible and open the right addresses (checked on a windows-dev build capture, 2026-12-07).
- An Android unit test checks the new keys exist in both locales.
- The overview e2e passes with the new downloads row.

## Limitations and next steps

- No Linux release yet: the AppImage needs QtWebEngine built with codecs, which an ordinary CI runner does not do.
- The Android release appears once the owner adds the signing key to the repository secrets and pushes a tag.
- The iOS build has not been checked in Xcode: Native iOS Client.

## Related notes

- [[docs/en/Home]]
- [[docs/en/Features/Authentication]]
- [[docs/en/Features/Project Overview]]
- [[docs/en/Features/Native Desktop Client]]
- [[docs/en/Features/Native Android Client]]
