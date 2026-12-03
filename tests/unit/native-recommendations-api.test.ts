import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentAccount: vi.fn(),
  rpc: vi.fn(),
  rooms: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: () => {
    throw new Error("cookies must not be read for a native request");
  },
}));
vi.mock("../../src/lib/supabase/server", () => ({
  currentAccount: mocks.currentAccount,
}));

import { GET, POST } from "../../src/app/api/native/v1/recommendations/route";

const room = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  owner_id: "90000000-0000-4000-8000-000000000009",
  name: "Movie night",
  description: "",
  format: "video",
  visibility: "public",
  url: "",
  art: "orbit",
  closed_at: null,
  created_at: "2026-11-01T00:00:00Z",
  fandom_id: null,
  ...over,
});
const a = "10000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const chain = () => {
  const q = {
    select: () => q,
    is: () => q,
    eq: () => q,
    order: () => q,
    limit: () => mocks.rooms(),
  };
  return q;
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.currentAccount.mockResolvedValue({
    client: { from: chain, rpc: mocks.rpc },
    user: null,
  });
  mocks.rooms.mockResolvedValue({
    data: [room(a), room(b, { fandom_id: "anime-0" })],
    error: null,
  });
});

describe("native recommendations", () => {
  it("ranks for a guest from the device record and live counts", async () => {
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "public_room_live"
        ? { data: { [a]: 1 }, error: null }
        : { data: null, error: null },
    );
    const taste = {
      v: 1,
      d: "2026-12-03",
      f: { "anime-0": 4 },
      s: {},
      o: {},
      r: {},
    };
    const res = await POST(
      new Request("http://localhost/api/native/v1/recommendations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locale: "en", taste }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.personalized).toBe(true);
    expect(body.items[0].room.id).toBe(b);
    expect(body.items[0].reason.key).toBe("recoFandom");
    expect(body.items[1].people).toBe(1);
    // A guest never asks for account signals.
    expect(mocks.rpc).not.toHaveBeenCalledWith("recommendation_signals");
  });

  it("still answers when migration 2900 is missing", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    const res = await GET(
      new Request("http://localhost/api/native/v1/recommendations"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(2);
    expect(body.personalized).toBe(false);
  });

  it("ignores a malformed device record and refuses unknown fields", async () => {
    mocks.rpc.mockResolvedValue({ data: {}, error: null });
    const post = (body: unknown) =>
      POST(
        new Request("http://localhost/api/native/v1/recommendations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    expect((await (await post({ taste: { v: 9 } })).json()).personalized).toBe(
      false,
    );
    expect((await post({ user: "x" })).status).toBe(400);
  });
});
