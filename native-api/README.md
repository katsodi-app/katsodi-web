# Native API server

The `/api/native/v1` routes the desktop, Android and iOS apps call, bundled into one standalone Node server so the apps can be developed without running the whole website. The full description is in [[docs/en/Features/Native API Server]].

- `build.mjs` bundles every `src/app/api/native/v1/**/route.ts` with `server.ts` into `dist/server.mjs` (git-ignored) with esbuild. Next-only modules are swapped for the small files in `shims/`, so the website and this server run the same handlers.
- `server.ts` is the HTTP entry point on `http://127.0.0.1:8787`.

```sh
# From web/
npm run native:api         # build and start (reads .env.local if present)
npm run native:api:build   # build only
```

The Android emulator reaches it as `http://10.0.2.2:8787`. After adding or changing a route, restart the server: the bundle is built at start.
