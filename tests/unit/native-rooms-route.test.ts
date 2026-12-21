import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ liveRooms: vi.fn() }));
vi.mock("@/lib/server/live-rooms", () => ({ liveRooms: mocks.liveRooms }));
vi.mock("@/lib/server/room-operations", () => ({ createRoom: vi.fn() }));
import { GET } from "../../src/app/api/native/v1/rooms/route";

const request = () => new Request("https://katsodi.test/api/native/v1/rooms");

beforeEach(() => mocks.liveRooms.mockReset());

// [[docs/Features/Native API Server]]: the apps' room list carries who is inside.
describe("GET /api/native/v1/rooms", () => {
  it("returns the open rooms with the people inside each", async () => {
    const room = { id: "00000000-0000-4000-8000-000000000001", name: "Dune night" };
    mocks.liveRooms.mockResolvedValue({
      status: "ok",
      signedIn: false,
      rooms: [room],
      live: { [room.id]: 3 },
    });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rooms: [room],
      signedIn: false,
      live: { [room.id]: 3 },
      // A video room: no cover lookup.
      covers: {},
    });
    expect(mocks.liveRooms).toHaveBeenCalledWith(50);
  });

  it("keeps the error codes the apps already handle", async () => {
    mocks.liveRooms.mockResolvedValue({ status: "unconfigured" });
    const unconfigured = await GET(request());
    expect(unconfigured.status).toBe(503);
    expect((await unconfigured.json()).error.code).toBe("not_configured");
    mocks.liveRooms.mockResolvedValue({ status: "error", signedIn: false });
    const failed = await GET(request());
    expect(failed.status).toBe(503);
    expect((await failed.json()).error.code).toBe("unavailable");
  });
});
