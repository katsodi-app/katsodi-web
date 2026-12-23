import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { noticeSchema, noticeText } from "@/lib/notices";
import { lifecycleConfig } from "./room-lifecycle";
import { pushKeys, sendPush } from "./web-push";

const claimed = z.array(
  noticeSchema.pick({ id: true, kind: true, data: true, expires_at: true }).extend({
    endpoint: z.string(),
    p256dh: z.string(),
    auth: z.string(),
    locale: z.enum(["ru", "en", "pl"]),
  }),
);

/**
 * Called by the scheduler: makes the reminders that are due (migration 4000)
 * and sends new notices to the browsers that agreed. Without push keys the
 * notices still appear in open apps; nothing is claimed then.
 */
export async function dispatchPush(): Promise<{ sent: number }> {
  const config = lifecycleConfig(),
    keys = pushKeys();
  if (!config || !keys) return { sent: 0 };
  const db = createClient(config.url, config.admin, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(8000) }),
    },
  });
  const result = await db.rpc("claim_push");
  const list = claimed.safeParse(result.data);
  if (result.error || !list.success) return { sent: 0 };
  let sent = 0;
  // A few at a time: one slow service does not hold the rest for long.
  for (let i = 0; i < list.data.length; i += 20)
    await Promise.all(
      list.data.slice(i, i + 20).map(async (notice) => {
        const outcome = await sendPush(
          notice,
          JSON.stringify({
            ...noticeText(notice, notice.locale),
            tag: `${notice.kind}:${notice.data.event_id ?? notice.data.invite_id ?? notice.id}`,
          }),
          (Date.parse(notice.expires_at) - Date.now()) / 1000,
          keys,
        );
        if (outcome === "sent") sent++;
        if (outcome === "gone")
          await db.rpc("drop_push_subscription", {
            p_endpoint: notice.endpoint,
          });
      }),
    );
  return { sent };
}
