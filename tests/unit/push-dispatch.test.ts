import { createECDH } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: mocks.rpc }),
}));
import { dispatchPush } from "../../src/lib/server/push-dispatch";

const pair = createECDH("prime256v1");
pair.generateKeys();
const event = "80000000-0000-4000-8000-000000000001";
const notice = (endpoint: string) => ({
  id: "80000000-0000-4000-8000-000000000002",
  kind: "event_soon",
  data: { event_id: event, title: "Arcane" },
  expires_at: new Date(Date.now() + 600000).toISOString(),
  endpoint,
  p256dh: pair.getPublicKey("base64url"),
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  locale: "en",
});
beforeEach(() => {
  mocks.rpc.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
  vi.stubEnv("VOICE_WORKER_SECRET", "secret");
  vi.stubEnv("WEB_PUSH_PUBLIC_KEY", pair.getPublicKey("base64url"));
  vi.stubEnv(
    "WEB_PUSH_PRIVATE_KEY",
    Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()])
      .subarray(-32)
      .toString("base64url"),
  );
  vi.stubEnv("WEB_PUSH_SUBJECT", "https://katsodi.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sends each notice and forgets the browsers that are gone", async () => {
  mocks.rpc.mockImplementation(async (name: string) => ({
    data:
      name === "claim_push"
        ? [
            notice("https://fcm.googleapis.com/fcm/send/alive"),
            notice("https://fcm.googleapis.com/fcm/send/gone"),
          ]
        : null,
    error: null,
  }));
  vi.stubGlobal(
    "fetch",
    async (url: URL) =>
      new Response(null, { status: url.href.endsWith("gone") ? 410 : 201 }),
  );
  expect(await dispatchPush()).toEqual({ sent: 1 });
  expect(mocks.rpc).toHaveBeenLastCalledWith("drop_push_subscription", {
    p_endpoint: "https://fcm.googleapis.com/fcm/send/gone",
  });
});
it("claims nothing without keys, and survives a missing migration", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
  expect(await dispatchPush()).toEqual({ sent: 0 });
  mocks.rpc.mockClear();
  vi.stubEnv("WEB_PUSH_PRIVATE_KEY", "");
  expect(await dispatchPush()).toEqual({ sent: 0 });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
