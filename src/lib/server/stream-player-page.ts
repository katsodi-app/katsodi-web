/**
 * Katsodi's stream page for the website (/embed/stream): plays one direct
 * HLS link with hls.js (or the browser's own HLS, as in Safari) inside a
 * sandboxed frame of the room player.
 *
 * Why a separate page: hls.js fetches the playlist and segments itself, so
 * it needs connect-src to any https host. Running it here, in a frame
 * sandboxed without allow-same-origin (an opaque origin: no Katsodi
 * cookies, storage or DOM), keeps the site's own connect-src closed. The
 * page holds no Katsodi data and reads nothing from the request.
 *
 * Rules kept here, not only on the server:
 * - only an https .m3u8 link without credentials is loaded;
 * - no cookies are sent with stream requests (withCredentials false) and
 *   the page sends no Referer (Referrer-Policy: no-referrer);
 * - an encrypted stream stops at its first key request (no key or
 *   licence is ever fetched); the light build of hls.js has no EME/DRM;
 * - commands are accepted only from the embedding Katsodi page.
 *
 * Protocol (postMessage, { katsodiStream: 1, ... }):
 * parent → page: op hello | load {src, controls} | play {id} | pause |
 *   seek {time} | volume {value 0–100}
 * page → parent: ev page | ready | play | pause | ended | seek | state |
 *   played {id, ok} | error {code}, each with time, duration, paused, live.
 */

import { STREAM_HLS_SCRIPT, STREAM_PLAYER_SCRIPT } from "../stream-page";

/**
 * The page's policy (next.config.ts sets it for /embed/stream/*; route
 * headers would be replaced by the site-wide block). Scripts only from
 * this origin, media and requests to any https host, framed only by
 * Katsodi itself.
 */
export const STREAM_PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "media-src blob: https:",
  "connect-src https:",
  "img-src data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

export function streamPlayerHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Katsodi stream</title>
</head>
<body>
<script src="${STREAM_HLS_SCRIPT}"></script>
<script src="${STREAM_PLAYER_SCRIPT}"></script>
</body>
</html>
`;
}

export const streamPlayerScript = String.raw`(() => {
  "use strict";
  const root = document.documentElement, body = document.body;
  root.style.cssText = "height:100%;background:#000";
  body.style.cssText = "margin:0;height:100%;overflow:hidden;background:#000";
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.style.cssText = "display:block;width:100%;height:100%;object-fit:contain;background:#000";
  body.appendChild(video);
  let hls = null, src = "", live = false, failed = false;

  function send(ev, extra) {
    const length = video.duration;
    const message = {
      katsodiStream: 1, ev, live, paused: video.paused,
      time: live ? 0 : video.currentTime || 0,
      duration: live || !isFinite(length) ? 0 : length || 0,
    };
    try { parent.postMessage(Object.assign(message, extra || {}), "*"); } catch (_) {}
  }
  function teardown() {
    if (hls) { try { hls.destroy(); } catch (_) {} hls = null; }
    video.removeAttribute("src");
    try { video.load(); } catch (_) {}
  }
  function fail(code) {
    if (failed) return;
    failed = true;
    teardown();
    send("error", { code });
  }
  function valid(text) {
    try {
      const url = new URL(text);
      return url.protocol === "https:" && !url.username && !url.password && text.length <= 2048 &&
        /\.m3u8?$/i.test(url.pathname) ? url.href : "";
    } catch (_) { return ""; }
  }
  function load(next, controls) {
    const url = valid(String(next || ""));
    if (!url) return fail("invalid");
    video.controls = !!controls;
    if (url === src && !failed) return;
    teardown();
    failed = false; src = url; live = false;
    const H = window.Hls;
    if (H && H.isSupported()) {
      hls = new H({
        enableWorker: false,
        xhrSetup(xhr) { xhr.withCredentials = false; },
      });
      // An encrypted stream: stop before any key is requested.
      hls.on(H.Events.KEY_LOADING, () => fail("protected"));
      hls.on(H.Events.LEVEL_LOADED, (_event, data) => {
        live = !!(data && data.details && data.details.live);
      });
      hls.on(H.Events.ERROR, (_event, data) => {
        if (data && data.fatal) fail(data.type === H.ErrorTypes.NETWORK_ERROR ? "network" : "media");
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
    } else {
      fail("unsupported");
    }
  }

  video.addEventListener("loadedmetadata", () => {
    if (!hls) live = !isFinite(video.duration);
    if (!failed) send("ready");
  });
  video.addEventListener("play", () => send("play"));
  video.addEventListener("pause", () => { if (!video.ended) send("pause"); });
  video.addEventListener("ended", () => send("ended"));
  video.addEventListener("seeked", () => send("seek"));
  video.addEventListener("timeupdate", () => send("state"));
  video.addEventListener("error", () => { if (src) fail("media"); });

  window.addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.katsodiStream !== 1) return;
    switch (data.op) {
      case "hello": send("page"); break;
      case "load": load(data.src, data.controls); break;
      case "play": {
        const id = Number(data.id) || 0;
        let started;
        try { started = video.play(); } catch (_) { started = Promise.reject(); }
        Promise.resolve(started).then(() => send("played", { id, ok: true }), () => send("played", { id, ok: false }));
        break;
      }
      case "pause": video.pause(); break;
      case "seek": {
        const time = Number(data.time);
        if (!live && isFinite(time) && time >= 0 && time <= 172800) video.currentTime = time;
        break;
      }
      case "volume": {
        const value = Number(data.value);
        if (isFinite(value)) video.volume = Math.max(0, Math.min(1, value / 100));
        break;
      }
      // A catch-up speed for the room's sync.
      case "rate": {
        const value = Number(data.value);
        if (!live && isFinite(value)) video.playbackRate = Math.max(0.85, Math.min(1.15, value));
        break;
      }
    }
  });
  send("page");
})();
`;
