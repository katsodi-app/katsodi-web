import { readFile } from "node:fs/promises";
import path from "node:path";
export const runtime = "nodejs";

/**
 * hls.js (Apache-2.0, https://github.com/video-dev/hls.js), its light build:
 * HLS playback without subtitles, alternate audio or EME/DRM. Served from
 * this origin so the stream page needs no third-party script host; the file
 * is traced into the build (next.config.ts outputFileTracingIncludes).
 */
const file = path.join(
  process.cwd(),
  "node_modules",
  "hls.js",
  "dist",
  "hls.light.min.js",
);
const manifest = path.join(process.cwd(), "node_modules", "hls.js", "package.json");
let cached: Promise<string> | null = null;

export async function GET() {
  // The minified build carries no licence banner: name it (Apache-2.0 §4).
  cached ??= Promise.all([
    readFile(file, "utf8"),
    readFile(manifest, "utf8").then(
      (text) => String(JSON.parse(text).version || ""),
      () => "",
    ),
  ]).then(
    ([code, version]) =>
      `/*! hls.js ${version} | Apache License 2.0 | (c) hls.js contributors | https://github.com/video-dev/hls.js/blob/master/LICENSE */\n${code}`,
  );
  try {
    return new Response(await cached, {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=86400",
      },
    });
  } catch {
    cached = null;
    return new Response("", { status: 503 });
  }
}
