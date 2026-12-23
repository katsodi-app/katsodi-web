// A test room on this computer: the part of the native API a room's player
// needs, kept in memory, so several copies of the apps (Windows, Linux, an
// Android emulator) can watch together without accounts, a database or the
// production server. The player page, the link resolver and the stream check
// are the website's own code, bundled from src/ as it is now.
//
//   node --env-file-if-exists=.env.local native-api/test-room.mjs [link] [--port 8790]
//
// For tests only: it listens on loopback, knows two made-up people ("host"
// and everyone else a member) and accepts any password. It is not part of the
// website or of any release (docs/Features/Player Test Launcher).
//
//   GET  /test/source?url=<link>   changes what the room plays (as a host's
//        "change the link" does): /test/state shows the room.
// The player page is also served over https on the next port, with a
// certificate made for this run only (needs openssl): VK's player refuses a
// page that is not https. The test apps accept it on loopback alone.
//   KATSODI_TEST_DELAY=<ms>        answers this much later each way, as a far server would.
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const port = Number(option("--port", "8790"));
const delay = Math.max(0, Math.min(2000, Number(process.env.KATSODI_TEST_DELAY) || 0));

const shim = (name) => join(here, "shims", name);
const outfile = join(here, "dist/test-room-lib.mjs");
await build({
  stdin: {
    contents: `
      export { nativePlayerPage, nativePlayerHeaders } from "@/lib/server/native-player-page";
      export { resolvePlayer } from "@/lib/server/player-resolver";
      export { mediaDetails } from "@/lib/server/media-details";
      export { playableStream } from "@/lib/server/media-scan";`,
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  tsconfig: join(root, "tsconfig.json"),
  alias: { "server-only": shim("server-only.ts"), "next/headers": shim("next-headers.ts"), "next/cache": shim("next-cache.ts") },
  packages: "external",
  logLevel: "warning",
});
const lib = await import(pathToFileURL(outfile).href);

const ROOM = "20000000-0000-4000-8000-000000000001";
const OWNER = "10000000-0000-4000-8000-000000000001";
const userId = (name) =>
  name === "host" ? OWNER : `10000000-0000-4000-8000-${createHash("sha256").update(name).digest("hex").slice(0, 12)}`;
const users = new Map([[OWNER, "host"]]);

const room = {
  id: ROOM, owner_id: OWNER, name: "Player test", description: "", format: "video", visibility: "public",
  url: args[0] || "https://www.youtube.com/watch?v=aqz-KE-bpKQ", art: "orbit", closed_at: null,
  created_at: new Date().toISOString(), fandom_id: null,
};
let playback = null; // { state, position, at, updated_at, source_url }
// Room invitations between friends (migration 3600): everyone signed in here
// is everyone's friend. id → { id, from, to, ends, answered }
const invitations = new Map();

// Reactions, readiness and the 3-2-1 (migration 3700), and a reminder of a
// planned evening (4000): GET /test/event opens one for everybody here.
let reactions = [], ready = new Set(), readyFor = "", countdown = null, event = null;
const EVENT = "30000000-0000-4000-8000-000000000001";
const LEAD = 4500;
function moments() {
  const now = Date.now();
  reactions = reactions.filter((r) => now - r.at < 12000);
  if (readyFor !== room.url) { ready = new Set(); readyFor = room.url; }
  return {
    now: new Date(now).toISOString(), ready: [...ready],
    countdown: countdown && { id: countdown.id, starts_at: new Date(countdown.starts).toISOString(), started_by: countdown.by },
    reactions: reactions.map(({ id, user_id, reaction }) => ({ id, user_id, reaction })),
  };
}

// As get_room_playback: a playing position moves on to the moment of the answer.
const playbackNow = () =>
  playback && playback.source_url === room.url
    ? {
        state: playback.state,
        position: Math.min(172800, playback.position + (playback.state === "playing" ? (Date.now() - playback.at) / 1000 : 0)),
        updated_at: playback.updated_at,
        source_url: playback.source_url,
      }
    : null;

function snapshot(me) {
  const people = [...users].map(([id, name]) => ({ id, name }));
  return {
    serverTime: new Date().toISOString(),
    room, joined: !!me, userId: me || null,
    members: people.map(({ id }) => ({ user_id: id, role: id === OWNER ? "owner" : "member", status: "active" })),
    profiles: people.map(({ id, name }) => ({ id, username: name.replace(/[^a-z0-9_]/g, "_"), display_name: name })),
    messages: [], queue: [], bots: [], invites: [], playback: playbackNow(), moments: moments(), blocked: [],
  };
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const body = async (request) => {
  let text = "";
  for await (const chunk of request) if ((text += chunk).length > 65536) return {};
  try { return JSON.parse(text || "{}"); } catch { return {}; }
};
const refuse = (status, code) => [status, { error: { code, messageKey: "native.errorInvalid", retryable: false, requestId: randomUUID() } }];

async function answer(request, url) {
  const path = url.pathname;
  const token = (request.headers.authorization || "").replace(/^Bearer /, "");
  const me = users.has(token) ? token : "";
  const origin = `http://${request.headers.host}`;
  if (path === "/auth/v1/token") {
    const given = await body(request);
    const name = String(given.email || given.refresh_token || "member").split("@")[0].toLowerCase().slice(0, 24);
    const id = userId(name);
    users.set(id, name);
    return [200, { access_token: id, refresh_token: name, token_type: "bearer", expires_in: 86400,
                   user: { id, email: `${name}@test.invalid`, email_confirmed_at: room.created_at } }];
  }
  if (path === "/auth/v1/logout") return [200, {}];
  if (path === "/test/source") {
    room.url = url.searchParams.get("url") || room.url;
    playback = null;
    return [200, { url: room.url }];
  }
  if (path === "/test/state") return [200, { room: room.url, now: Date.now(), playback: playbackNow(), people: [...users.values()],
                                             ready: moments().ready.map((id) => users.get(id)), countdown,
                                             securePort: secure ? port + 1 : null }];
  if (path === "/test/event") {
    event = { id: randomUUID(), at: Date.now() };
    return [200, { event: EVENT }];
  }
  if (!path.startsWith("/api/native/v1/")) return refuse(404, "not_found");
  const route = path.slice("/api/native/v1/".length).replace(/\/$/, "");
  if (route === "meta")
    return [200, { apiVersion: 1, minimumClientVersion: null, serverTime: new Date().toISOString(),
                   supabase: { url: origin, publishableKey: "test" }, features: { voice: false }, update: null }];
  if (route === "me") {
    const name = users.get(me) || "guest";
    return [200, { id: me, email: `${name}@test.invalid`, profile: { id: me, displayName: name, username: name, hasAvatar: false } }];
  }
  if (route === "rooms") return [200, { rooms: [room], live: { [ROOM]: users.size } }];
  if (route === `rooms/${ROOM}`) return [200, snapshot(me)];
  if (route === `rooms/${ROOM}/player`) {
    const [player, details, stream] = await Promise.all([
      lib.resolvePlayer(room.url),
      lib.mediaDetails(room.url).catch(() => null),
      lib.playableStream(room.url).catch(() => null),
    ]);
    return [200, { player, details, stream }];
  }
  if (route === `rooms/${ROOM}/playback` && request.method === "POST") {
    const given = await body(request);
    if (me !== OWNER) return refuse(403, "access_denied");
    if (given.source !== room.url || !["playing", "paused"].includes(given.state) || !(given.position >= 0)) return refuse(409, "conflict");
    if (playback && Date.now() - playback.at < 200) return refuse(429, "rate_limited");
    playback = { state: given.state, position: given.position, at: Date.now(), updated_at: new Date().toISOString(), source_url: room.url };
    console.log(`${playback.updated_at} host: ${given.state} at ${given.position.toFixed(2)} s`);
    return [200, { playback: playbackNow() }];
  }
  if (route === "friends") {
    const friends = [...users].filter(([id]) => id !== me)
      .map(([id, name]) => ({ id, username: name.replace(/[^a-z0-9_]/g, "_"), display_name: name, seconds: 0 }));
    return [200, { friends, incoming: [], outgoing: [], blocked: [] }];
  }
  if (route === `rooms/${ROOM}/invite-friend` && request.method === "POST") {
    const given = await body(request);
    if (!me || !users.has(given.friendId) || given.friendId === me) return refuse(403, "access_denied");
    const old = [...invitations.values()].find((i) => i.from === me && i.to === given.friendId);
    if (old && Date.now() - old.at < 20000) return refuse(429, "rate_limited");
    const invite = { id: old?.id || randomUUID(), from: me, to: given.friendId, at: Date.now(), ends: Date.now() + 180000, answered: false };
    invitations.set(invite.id, invite);
    console.log(`${users.get(me)} invites ${users.get(invite.to)}`);
    return [201, { expiresAt: new Date(invite.ends).toISOString() }];
  }
  if (route === "me/invitations") {
    const open = [...invitations.values()].filter((i) => i.to === me && !i.answered && i.ends > Date.now());
    return [200, { serverTime: new Date().toISOString(), invitations: open.map((i) => ({
      id: i.id, roomId: ROOM, roomName: room.name, roomFormat: room.format, fromId: i.from,
      fromUsername: users.get(i.from), fromDisplayName: users.get(i.from),
      createdAt: new Date(i.at).toISOString(), expiresAt: new Date(i.ends).toISOString() })) }];
  }
  const answering = /^me\/invitations\/([^/]+)$/.exec(route);
  if (answering && request.method === "POST") {
    const given = await body(request);
    const invite = invitations.get(answering[1]);
    if (!invite || invite.to !== me || invite.answered || invite.ends <= Date.now()) return refuse(404, "not_found");
    invite.answered = true;
    console.log(`${users.get(me)} ${given.accept ? "accepts" : "declines"} the invitation`);
    return [200, { roomId: given.accept ? ROOM : null }];
  }
  if (route === `rooms/${ROOM}/moments` && me) return [200, moments()];
  if (route === `rooms/${ROOM}/reactions` && request.method === "POST" && me) {
    const given = await body(request);
    reactions.push({ id: randomUUID(), user_id: me, reaction: String(given.reaction).slice(0, 10), at: Date.now() });
    return [200, {}];
  }
  if (route === `rooms/${ROOM}/ready` && request.method === "POST" && me) {
    const given = await body(request);
    if (given.source !== room.url) return refuse(409, "conflict");
    moments();
    if (given.ready) ready.add(me); else ready.delete(me);
    console.log(`${users.get(me)} is ${given.ready ? "" : "not "}ready`);
    return [200, {}];
  }
  if (route === `rooms/${ROOM}/countdown` && request.method === "POST" && me) {
    const given = await body(request);
    if (given.action === "finish") {
      // Whoever asks first starts the shared timeline; the others find it started.
      if (!countdown || countdown.id !== given.countdown || Date.now() < countdown.starts - 50) return [200, { started: false }];
      countdown = null;
      playback = { state: "playing", position: playbackNow()?.position ?? 0, at: Date.now(), updated_at: new Date().toISOString(), source_url: room.url };
      console.log(`${playback.updated_at} ${users.get(me)} finishes the countdown`);
      return [200, { started: true }];
    }
    if (me !== OWNER) return refuse(403, "access_denied");
    countdown = given.action === "start" ? { id: randomUUID(), starts: Date.now() + LEAD, by: me } : null;
    return [200, {}];
  }
  if (route === "reports" && request.method === "POST" && me) {
    const given = await body(request);
    console.log(`${users.get(me)} reports a ${given.type}: ${given.reason}`);
    return [201, {}];
  }
  if (route === "me/notifications")
    return [200, { serverTime: new Date().toISOString(), unread: event ? 1 : 0, notifications: event ? [{
      id: event.id, kind: "event_open", eventId: EVENT, title: "Movie night", startsAt: new Date(event.at).toISOString(),
      createdAt: new Date(event.at).toISOString(), read: false }] : [] }];
  if (route === `events/${EVENT}/room` && me) return [200, { roomId: ROOM }];
  if (/^rooms\/[^/]+\/(join|presence|occupancy)$/.test(route)) return [200, {}];
  return refuse(404, "not_found");
}

const serve = async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname === "/api/native/v1/player") {
    const nonce = randomUUID();
    response.writeHead(200, lib.nativePlayerHeaders(nonce));
    response.end(lib.nativePlayerPage(nonce));
    return;
  }
  await sleep(delay);
  const [status, json] = await answer(request, url).catch((error) => (console.error(error), refuse(500, "server_error")));
  await sleep(delay);
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(json));
};

/** A key and certificate for this run, or null without openssl. */
function certificate() {
  const folder = mkdtempSync(join(tmpdir(), "katsodi-test-room-"));
  const key = join(folder, "key.pem"), cert = join(folder, "cert.pem");
  const tools = ["openssl", "C:/Program Files/Git/usr/bin/openssl.exe", "C:/Program Files/Git/mingw64/bin/openssl.exe"];
  try {
    for (const tool of tools) {
      if (tool.includes("/") && !existsSync(tool)) continue;
      try {
        execFileSync(tool, ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
          "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1", "-keyout", key, "-out", cert],
          { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
        return { key: readFileSync(key), cert: readFileSync(cert) };
      } catch { /* the next one */ }
    }
    return null;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const secure = certificate();
if (secure) createSecureServer(secure, serve).listen(port + 1, "127.0.0.1");
createServer(serve).listen(port, "127.0.0.1", () =>
  console.log(`test room: http://127.0.0.1:${port}  room ${ROOM}\nplays ${room.url}\nplayer page: ${
    secure ? `https://localhost:${port + 1}` : "http only (no openssl: VK will not play)"}`));
