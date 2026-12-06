import { streamPlayerHtml } from "@/lib/server/stream-player-page";

/**
 * The website's stream page (see src/lib/server/stream-player-page.ts):
 * static, public, no cookies or account read. Its policy and frame rules
 * come from next.config.ts (/embed/stream).
 */
export function GET() {
  return new Response(streamPlayerHtml(), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
