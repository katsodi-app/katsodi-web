# Contributing to Katsodi

Thank you for helping! This repository holds the Katsodi website and its API (Next.js).

## Ideas and bugs

- Open an issue in this repository. For a bug, include the page address, your browser and the steps that led to it.
- Search the existing issues first; add details to one that matches.
- Questions and discussion: [Discord](https://discord.gg/hDpZq49wCU) or [Telegram](https://t.me/katsodi).
- Security problems go privately, not in issues: see [SECURITY.md](./SECURITY.md).

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep each pull request to one change, with small logical commits.
3. Run the checks before opening it:

```bash
pnpm lint && pnpm typecheck && pnpm unit && pnpm docs:check
pnpm build
pnpm e2e   # for interface changes
```

4. Describe what changed and how you checked it; add screenshots for interface changes.

- New user-facing text goes into every locale in `src/lib/i18n.ts` (Russian, English, Polish).
- A new feature gets a note in `docs/Features` (Russian and English) linked from `docs/Home.md`.
- Do not commit secrets (`.env` files, keys, keystores) or build output.
- Katsodi syncs playback and links to licensed sources; it never hosts or rips video or music, and pull requests that bypass DRM, paywalls, ads or embed restrictions will not be accepted.

## Licence

By contributing you agree that your contribution is released under the project's licence: the [GNU AGPL-3.0](./LICENSE) with the additional terms in [NOTICE](./NOTICE), including the attribution "Based on Katsodi by Veracept".

<!-- Katsodi monorepo: web/, published as katsodi-web. Obsidian vault index: [[docs/Home]] -->
