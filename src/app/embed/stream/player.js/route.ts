import { streamPlayerScript } from "@/lib/server/stream-player-page";

/** The stream page's own script (external: the page allows no inline script). */
export function GET() {
  return new Response(streamPlayerScript, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
