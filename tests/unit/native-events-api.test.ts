import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  user: { id: "10000000-0000-4000-8000-000000000001" } as null | { id: string },
}));
vi.mock("next/headers", () => ({
  cookies: () => {
    throw new Error("cookies must not be read for a native request");
  },
}));
vi.mock("@/lib/supabase/server", () => {
  const caller = async () => ({ client: { rpc: mocks.rpc }, user: mocks.user });
  return {
    currentAccount: caller,
    currentActor: caller,
    serverSupabase: async () => ({ rpc: mocks.rpc }),
  };
});
import { GET as list } from "../../src/app/api/native/v1/events/route";
import { POST as attend } from "../../src/app/api/native/v1/events/[eventId]/attendance/route";
import { POST as room } from "../../src/app/api/native/v1/events/[eventId]/room/route";
import {
  DELETE as read,
  GET as notices,
} from "../../src/app/api/native/v1/me/notifications/route";
import { changeEvent, planEvent } from "../../src/lib/server/events";

const event = "80000000-0000-4000-8000-000000000001",
  opened = "20000000-0000-4000-8000-000000000001";
const bearer = `Bearer ${"a".repeat(20)}.${"b".repeat(40)}.${"c".repeat(30)}`;
const request = (method = "GET", body?: unknown, auth = true) =>
  new Request("http://localhost/api/native/v1/x", {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: bearer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const params = { params: Promise.resolve({ eventId: event }) };
const row = {
  id: event,
  title: "Movie night",
  description: "",
  format: "video",
  visibility: "public",
  fandom_id: null,
  url: "",
  starts_at: "2026-12-24T20:00:00+00:00",
  cancelled: false,
  opened: false,
  room_open: false,
  public_room: null,
  host_name: "Luna",
  host_id: null,
  mine: false,
  going: true,
  count: 2,
};
beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.user = { id: "10000000-0000-4000-8000-000000000001" };
});

describe("events for the apps", () => {
  it("lists them, and says unavailable before the migration", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { now: "2026-12-24T19:00:00+00:00", events: [row] },
      error: null,
    });
    const answer = await (await list(request())).json();
    expect(JSON.stringify(answer)).toContain('"startsAt":"2026-12-24T20:00:00+00:00"');
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "" },
    });
    expect(JSON.stringify(await (await list(request())).json())).toContain(
      "unavailable",
    );
    expect((await list(request("GET", undefined, false))).status).toBe(401);
  });
  it("answers only a plain yes or no", async () => {
    expect((await attend(request("POST", { going: "yes" }), params)).status).toBe(400);
    expect((await attend(request("POST", { going: true, x: 1 }), params)).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect((await attend(request("POST", { going: true }), params)).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("attend_event", {
      p_event: event,
      p_going: true,
    });
  });
  it("opens or enters the evening's room", async () => {
    mocks.rpc.mockResolvedValue({ data: opened, error: null });
    const answer = await room(request("POST", { open: true }), params);
    expect(JSON.stringify(await answer.json())).toContain(opened);
    await room(request("POST", { open: false }), params);
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "open_event_room",
      "enter_event_room",
    ]);
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "22023", message: "event_time" },
    });
    expect((await room(request("POST", { open: true }), params)).status).toBe(400);
  });
  it("gives notifications without what the apps do not need", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: {
        unread: 1,
        items: [
          {
            id: opened,
            kind: "event_soon",
            data: { event_id: event, title: "Movie night", starts_at: row.starts_at, room_id: null },
            created_at: row.starts_at,
            expires_at: row.starts_at,
            read: false,
          },
        ],
      },
      error: null,
    });
    const text = JSON.stringify(await (await notices(request())).json());
    expect(text).toContain('"kind":"event_soon"');
    expect(text).toContain(`"eventId":"${event}"`);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await read(request("DELETE"))).status).toBe(200);
  });
});

describe("planning", () => {
  const plan = {
    title: "Movie night",
    description: "",
    starts_at: "2026-12-24T20:00:00.000Z",
    format: "video",
    visibility: "public",
    fandom_id: "",
    url: "",
  };
  it("checks the form before asking the database", async () => {
    for (const wrong of [
      { title: "ab" },
      { starts_at: "tomorrow" },
      { visibility: "secret" },
      { url: "http://example.com" },
      { fandom_id: "../x" },
    ])
      expect(await planEvent({ ...plan, ...wrong })).toEqual({
        ok: false,
        code: "invalid",
      });
    expect(await changeEvent("x", plan)).toEqual({ ok: false, code: "invalid" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("tells the person what is wrong", async () => {
    for (const [message, code] of [
      ["event_time", "eventTime"],
      ["event_limit", "eventLimit"],
      ["slow_down", "rateLimit"],
      ["account_suspended", "suspended"],
      ["other", "failed"],
    ]) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message } });
      expect(await planEvent(plan)).toEqual({ ok: false, code });
    }
    mocks.user = null;
    expect(await planEvent(plan)).toEqual({ ok: false, code: "auth" });
  });
});
