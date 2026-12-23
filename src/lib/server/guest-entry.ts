import "server-only";
import { serverSupabase } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";

let settings: { at: number; on: boolean } | null = null;

/** Whether "Allow anonymous sign-ins" is on in Supabase Auth (public setting). */
async function anonymousSignIns(): Promise<boolean> {
  const config = supabaseConfig();
  if (!config) return false;
  if (settings && Date.now() - settings.at < 60_000) return settings.on;
  let on = false;
  try {
    const response = await fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.key },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const body = response.ok ? await response.json() : null;
    on = body?.external?.anonymous_users === true;
  } catch {
    /* Unknown counts as off: the ordinary login is offered. */
  }
  settings = { at: Date.now(), on };
  return on;
}

/**
 * Whether this site lets guests in at all: migration 3900 is applied and
 * anonymous sign-in is on. Given a public room, also whether it admits them.
 */
export async function guestEntryReady(room?: string): Promise<boolean> {
  if (!(await anonymousSignIns())) return false;
  const client = await serverSupabase();
  if (!client) return false;
  const result = await client.rpc("guest_entry", {
    p_token: null,
    p_room: room ?? null,
  });
  return !result.error && result.data === "ok";
}

const attempts = new Map<string, number[]>();
const HOUR = 60 * 60 * 1000;
/**
 * At most 6 new guests an hour from one address. Supabase counts anonymous
 * sign-ins by address too, but it sees this server's, not the visitor's.
 */
export function guestAttemptAllowed(address: string, now = Date.now()) {
  const recent = (attempts.get(address) ?? []).filter((at) => now - at < HOUR);
  if (recent.length >= 6) return false;
  attempts.delete(address);
  attempts.set(address, [...recent, now]);
  // Bounded memory: the addresses seen longest ago go first.
  if (attempts.size > 5000)
    attempts.delete(attempts.keys().next().value as string);
  return true;
}
