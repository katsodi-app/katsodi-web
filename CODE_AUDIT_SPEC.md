# Katsodi: code, bug and vulnerability audit — specification

> Working spec for a full audit of the repository. See [[AGENTS]] for the project rules and [[docs/Specification]] for what the product must do. Findings go to [[CODE_AUDIT_REPORT]].

## 1. Scope

| Area | Paths | Trust boundary |
|---|---|---|
| Website API | `src/app/api/**`, `src/app/auth/**`, `src/app/invite/**`, `src/proxy.ts` | Public internet → server (service role key) |
| Server logic | `src/lib/server/**` | Called by routes and server actions |
| Native API | `src/app/api/native/v1/**`, `src/lib/server/native-*.ts`, `native-api/**` | Bearer token from desktop app |
| Database | `supabase/migrations/**` | RLS, `security definer` functions, storage policies |
| Native desktop | `native-desktop/src/**`, `native-desktop/qml/**` | Server responses, links, room content from other people |
| Electron desktop | `desktop/src/**` | Remote content in a privileged shell |
| Scripts / bot | `scripts/**`, `discord-bot/**` (untracked) | Secrets, outbound fetches |
| Supply chain | `package.json`, lockfiles, `.github/workflows/**` | Dependencies, CI tokens |

Out of scope: generated assets (`public/images`), third-party code under `node_modules`, Qt itself.

## 2. Threat model (what an attacker can do)

1. **Anonymous visitor** — calls any route, opens invite links, sends crafted URLs and bodies.
2. **Signed-in user** — calls Supabase directly with their JWT (RLS is the only guard), calls RPCs, edits rooms they don't own, reads others' private data.
3. **Room member** — posts chat text, links, images, demo URLs and annotations that other members' clients render.
4. **Malicious remote page** — an oEmbed / player / site-embed URL that the server fetches (SSRF) or that a client opens.
5. **Local attacker** — another process on the desktop (deep links, local API, token storage).

## 3. Checklist

### 3.1 Authentication and authorization
- [ ] Every mutating route checks a session (cookie or native bearer) before acting.
- [ ] Ownership/role checks (`owner`, `host`, member) on every room/demo/queue/member action — server side, not just UI.
- [ ] IDs from the URL are validated (UUID) and scoped to the caller; no IDOR on messages, images, invites, friends, profile media.
- [ ] Internal routes (`/api/internal/**`) require a secret compared in constant time; fail closed when the secret is unset.
- [ ] Service-role Supabase client never used where the user client + RLS would do; when used, the route re-checks permissions.
- [ ] Auth callback / confirm: `next` redirect param restricted to same-origin paths (open redirect).

### 3.2 Database (RLS and RPC)
- [ ] RLS enabled on every table; policies don't allow `update`/`delete` of others' rows or role self-escalation.
- [ ] `security definer` functions set `search_path`, check `auth.uid()`, and are not granted to `anon` without need.
- [ ] Storage buckets: object paths scoped by user id; no public write.
- [ ] New migration 2800 (nullable demo url) keeps the old checks.

### 3.3 Input handling
- [ ] All request bodies parsed with zod (or equivalent), sizes bounded (text length, image bytes, arrays).
- [ ] Uploads: MIME sniffed from bytes, size limit, re-encoded (sharp) — no SVG/HTML stored as images.
- [ ] URLs accepted from users: `http(s)` only; no `javascript:`/`file:`/`data:` reaching a link, iframe or `openExternal`.

### 3.4 Server-side request forgery
- [ ] Every server fetch of a user URL (oEmbed, page player parser, site embed, playlist import, lyrics, video search) blocks private/loopback/link-local hosts, limits redirects, time and body size.

### 3.5 Output and rendering
- [ ] No `dangerouslySetInnerHTML` with user data; iframes sandboxed; CSP sane.
- [ ] QML `Text` showing user content uses PlainText (or escapes) — rich text can load remote images / spoof links.
- [ ] `Qt.openUrlExternally` / `Links.openExternal` only with http(s).

### 3.6 Secrets and privacy
- [ ] No secrets in git history or the client bundle (`NEXT_PUBLIC_*` review).
- [ ] Logs don't print tokens; errors returned to clients don't leak internals.
- [ ] Desktop token stored in the OS credential store, not plain files.

### 3.7 Abuse and availability
- [ ] Rate limits / caps on chat, demo requests, invites, friend requests, uploads.
- [ ] Unbounded loops, timers, and retries in clients; memory growth in models.

### 3.8 Correctness bugs
- [ ] Race conditions (double submit, pending chat messages, playback sync).
- [ ] Error paths: promises without catch, null derefs, wrong status codes.
- [ ] i18n: RU/EN parity.

### 3.9 Desktop clients
- [ ] Electron: `contextIsolation`, `sandbox`, no `nodeIntegration`, navigation/`window.open` guarded, IPC validates senders.
- [ ] Deep links (`katsodi://`) validated; local HTTP API bound to 127.0.0.1 with a token.
- [ ] Native C++: bounds and lifetime issues (dangling `this` in lambdas, QPointer), TLS not disabled.

### 3.10 Supply chain and CI
- [ ] `npm audit` (prod deps) — triage high/critical.
- [ ] GitHub Actions: pinned actions, minimal `permissions`, no secrets on `pull_request_target`.

## 4. Method

1. Automated: `npm run lint`, `typecheck`, `unit`, `docs:check`, `npm audit --omit=dev`, secret grep over tracked files and history.
2. Pattern sweeps (grep) for the risky sinks above.
3. Manual read of every API route, the server helpers they call, all migrations' policies/functions, Electron main process, native network/link code.
4. Each finding: file:line, severity (critical / high / medium / low), exploit scenario, fix. Only confirmed findings are fixed; uncertain ones are listed as "to verify".
5. Fixes: small logical commits, tests where practical, checks re-run. No push, no DB changes (new migrations are written for the owner to apply).

## 5. Done when

- Every checklist item is marked checked, fixed, or listed as a known risk in the report.
- All checks pass (or the failing ones are reported with output).
- [[CODE_AUDIT_REPORT]] lists findings, fixes, commits and what remains.
