import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  account: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ currentAccount: mocks.account }));
import { liveRooms } from "../../src/lib/server/live-rooms";

const room = {
  id: "00000000-0000-4000-8000-000000000001",
  owner_id: "00000000-0000-4000-8000-000000000002",
  name: "Dune night",
  description: "",
  format: "video",
  visibility: "public",
  url: "https://www.youtube.com/watch?v=abc",
  art: "orbit",
  closed_at: null,
  created_at: "2026-12-03T20:00:00Z",
  fandom_id: "dune",
};

/** A Supabase client whose rooms query resolves to `result`. */
function client(result: { data: unknown; error: unknown }, live: unknown = {}) {
  const calls: { eq: unknown[][] } = { eq: [] };
  const query = {
    select: () => query,
    is: () => query,
    order: () => query,
    limit: () => query,
    eq: (...args: unknown[]) => {
      calls.eq.push(args);
      return query;
    },
    then: (resolve: (value: unknown) => unknown) => resolve(result),
  };
  return {
    calls,
    from: () => query,
    rpc: async (name: string) =>
      name === "public_room_live"
        ? { data: live, error: null }
        : { data: null, error: { message: "unexpected" } },
  };
}

beforeEach(() => mocks.account.mockReset());

describe("live rooms for Home", () => {
  it("is absent without a configured server", async () => {
    mocks.account.mockResolvedValue({ client: null, user: null });
    expect(await liveRooms()).toEqual({ status: "unconfigured" });
  });

  it("shows guests only public rooms, with who is inside", async () => {
    const c = client({ data: [room], error: null }, { [room.id]: 3 });
    mocks.account.mockResolvedValue({ client: c, user: null });
    expect(await liveRooms()).toMatchObject({
      status: "ok",
      signedIn: false,
      rooms: [{ id: room.id, name: "Dune night" }],
      live: { [room.id]: 3 },
    });
    expect(c.calls.eq).toEqual([["visibility", "public"]]);
  });

  it("leaves a signed-in reader's rooms to row-level security", async () => {
    const c = client({ data: [], error: null });
    mocks.account.mockResolvedValue({ client: c, user: { id: "u" } });
    expect(await liveRooms()).toMatchObject({ status: "ok", signedIn: true });
    expect(c.calls.eq).toEqual([]);
  });

  it("reports a failed or malformed read as an error, not as no rooms", async () => {
    mocks.account.mockResolvedValue({
      client: client({ data: null, error: { message: "down" } }),
      user: null,
    });
    expect(await liveRooms()).toEqual({ status: "error", signedIn: false });
    mocks.account.mockResolvedValue({
      client: client({ data: [{ id: "not-a-room" }], error: null }),
      user: null,
    });
    expect(await liveRooms()).toEqual({ status: "error", signedIn: false });
  });

  it("never rejects, so the streamed shelf always has a state", async () => {
    mocks.account.mockResolvedValue({
      client: {
        from: () => {
          throw new Error("network");
        },
        rpc: async () => ({ data: {}, error: null }),
      },
      user: { id: "u" },
    });
    expect(await liveRooms()).toEqual({ status: "error", signedIn: true });
  });
});
