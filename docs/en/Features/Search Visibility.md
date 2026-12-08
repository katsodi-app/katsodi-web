---
title: "Search Visibility"
type: feature
status: local-ready
created: 2026-12-08
updated: 2026-12-08
tags: [katsodi/feature]
---
# Search Visibility

> English · [[docs/Features/Search Visibility|Russian original]]

## Purpose
Search engines, AI crawlers and link previews in Discord and Telegram should see what Katsodi is before any script runs. A SEOmator audit (8 December 2026) showed that without robots.txt, a sitemap, canonical links, Open Graph and structured data the pages looked empty and identical.

## Users and roles
Visitors arriving from search and people sharing a link. There are no settings.

## User journeys
A katsodi.watch link in a messenger shows a card with a title, description and image. Search finds the home page, the overview, fandoms, the music chart and the policy pages; rooms, profiles, sign-in and settings stay out of results.

## Behavior
Every page sets its own canonical address, title and description through `pageMetadata` (`web/src/lib/site.ts`). Public pages are indexable; account, sign-in, sign-up, friends, saved, settings, rooms, profiles and creation forms carry `noindex`. robots.txt blocks only technical paths (`/api/`, `/auth/`, `/embed/`, `/invite/`, `/admin`): a crawler cannot read a page robots.txt blocks, so it would never see its `noindex`.

## Interface and states
Public pages arrive complete from the server. The root `loading.tsx` is gone, because React moved a large finished page behind its fallback ("Loading your space…"), and crawlers without JavaScript saw only that. The loading screen remains on private routes that wait for account data. The `/music` chart shows its first 50 tracks with a "Show all" button (search covers every track): the page's HTML went from 550 to about 330 KB.

## Implementation
`src/app/robots.ts` and `src/app/sitemap.ts` (public pages, catalogue fandoms and chart tracks, with no made-up dates). The root layout sets `metadataBase`, the default title and the preview, without a canonical. JSON-LD (`src/components/structured-data.tsx`): Organization, WebSite and SoftwareApplication for the web, Windows, Linux and Android on the home page; BreadcrumbList on public pages, fandoms and tracks. The preview card is `public/og/katsodi.png` (1200×630). `public/llms.txt` describes the site for AI agents. The language menu flag ([[docs/en/Features/Apple Emoji]]) loads at once instead of lazily; `/emoji/*` is cached for a week.

## Data and access
Public data only: fandom and track names. Room and profile names never reach the metadata.

## Security and privacy
Headers: HSTS with `includeSubDomains` (no `preload`: undoing it takes months) and `Cross-Origin-Opener-Policy: same-origin-allow-popups`. JSON-LD escapes `<` so data text cannot close the script element.

## Acceptance criteria
`/robots.txt` and `/sitemap.xml` answer 200; every page has its own canonical and Open Graph tags; private pages carry `noindex`; the home page shows text, not the loading screen, without JavaScript. Check with `seomator audit https://katsodi.watch --crawl -m 50`.

## Limitations and next steps
SEOmator 8.0.1 counts words with `\w` and skips Cyrillic, so Russian pages get a false "17 words". The CSP still allows inline scripts (Next.js); nonces are a separate task. The launch film on `/overview` needs captions. Submitting the domain to the HSTS preload list is the owner's decision.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Localization]]
- [[docs/en/Architecture]]
