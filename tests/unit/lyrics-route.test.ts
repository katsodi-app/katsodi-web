import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ account: vi.fn(), find: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ currentAccount: mocks.account }));
vi.mock("@/lib/server/lyrics", () => ({ findLyrics: mocks.find }));
import { GET } from "../../src/app/api/lyrics/route";

const ask = (query: string) =>
  new Request(`http://localhost/api/lyrics?${query}`);

describe("GET /api/lyrics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.account.mockResolvedValue({ client: {}, user: { id: "u" } });
    mocks.find.mockResolvedValue({
      synced: [],
      plain: "la",
      instrumental: false,
    });
  });
  it("finds lyrics for a signed-in account", async () => {
    const response = await GET(ask("title=Song&artist=Band&duration=200"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      lyrics: { synced: [], plain: "la", instrumental: false },
    });
    expect(mocks.find).toHaveBeenCalledWith("Song", "Band", 200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("is not an open proxy and checks the query", async () => {
    mocks.account.mockResolvedValueOnce({ client: {}, user: null });
    expect((await GET(ask("title=Song"))).status).toBe(401);
    expect((await GET(ask("artist=Band"))).status).toBe(400);
    expect((await GET(ask(`title=${"x".repeat(201)}`))).status).toBe(400);
    expect(mocks.find).not.toHaveBeenCalled();
  });
});
