import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  user: null as null | { id: string; is_anonymous?: boolean },
  address: "203.0.113.1",
}));
vi.mock("@/lib/supabase/server", () => {
  const actor = async () => ({
    client: {
      rpc: mocks.rpc,
      auth: { signInAnonymously: mocks.signIn, signOut: mocks.signOut },
    },
    user: mocks.user,
  });
  return { currentAccount: actor, currentActor: actor, serverSupabase: actor };
});
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": mocks.address }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("REDIRECT:" + path);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { enterAsGuest } from "../../src/lib/server/guest-actions";
import { guestAttemptAllowed } from "../../src/lib/server/guest-entry";
import { admitsGuests, GUEST_NAME } from "../../src/lib/guests";
import { initialResult } from "../../src/lib/server/contracts";

const room = "20000000-0000-4000-8000-000000000001",
  token = "A".repeat(43);
const enter = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: "Лёша",
    terms: "accepted",
    token,
    ...values,
  }))
    form.set(key, value);
  return enterAsGuest(initialResult, form);
};
let answers: Record<string, { data?: unknown; error: unknown }>;
const called = () => mocks.rpc.mock.calls.map(([name]) => name);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = null;
  mocks.address = `203.0.113.${Math.floor(Math.random() * 1e9)}`;
  answers = {
    guest_entry: { data: "ok", error: null },
    set_guest_name: { data: null, error: null },
    redeem_room_invite: { data: room, error: null },
    join_room: { data: null, error: null },
  };
  mocks.rpc.mockImplementation(async (name: string) => answers[name]);
  mocks.signIn.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
});

describe("entering as a guest", () => {
  it("asks the room, makes a guest, names them and opens the room", async () => {
    await expect(enter({})).rejects.toThrow(`REDIRECT:/room/${room}`);
    expect(called()).toEqual([
      "guest_entry",
      "set_guest_name",
      "redeem_room_invite",
    ]);
    expect(mocks.signIn).toHaveBeenCalledTimes(1);
  });
  it("opens a public room by its link", async () => {
    await expect(enter({ token: "", room })).rejects.toThrow(
      `REDIRECT:/room/${room}`,
    );
    expect(called()).toContain("join_room");
  });
  it("makes nobody when the room does not admit guests or the form is wrong", async () => {
    answers.guest_entry = { data: "closed", error: null };
    expect(await enter({})).toMatchObject({ code: "guestsClosed" });
    answers.guest_entry = { data: "full", error: null };
    expect(await enter({})).toMatchObject({ code: "guestsFull" });
    answers.guest_entry = { error: { code: "PGRST202", message: "" } };
    expect(await enter({})).toMatchObject({ code: "guestsUnavailable" });
    expect(await enter({ terms: "" })).toMatchObject({ code: "terms" });
    expect(await enter({ name: "@admin" })).toMatchObject({ code: "invalid" });
    expect(await enter({ token: "x" })).toMatchObject({ code: "invalid" });
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
  it("says when anonymous sign-in is off, and signs out a guest who got nowhere", async () => {
    mocks.signIn.mockResolvedValueOnce({
      error: { status: 422, code: "anonymous_provider_disabled" },
    });
    expect(await enter({})).toMatchObject({ code: "guestsUnavailable" });
    answers.redeem_room_invite = { error: { message: "guests_full" } };
    expect(await enter({})).toMatchObject({ code: "guestsFull" });
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });
  it("keeps someone already signed in, and an account's own name", async () => {
    mocks.user = { id: "a", is_anonymous: true };
    await expect(enter({})).rejects.toThrow("REDIRECT");
    expect(called()).toEqual(["set_guest_name", "redeem_room_invite"]);
    mocks.rpc.mockClear();
    mocks.user = { id: "a" };
    await expect(enter({})).rejects.toThrow("REDIRECT");
    expect(called()).toEqual(["redeem_room_invite"]);
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
});

it("limits new guests from one address to 6 an hour", () => {
  for (let i = 0; i < 6; i++) expect(guestAttemptAllowed("a", 0)).toBe(true);
  expect(guestAttemptAllowed("a", 1000)).toBe(false);
  expect(guestAttemptAllowed("b", 1000)).toBe(true);
  expect(guestAttemptAllowed("a", 3_600_001)).toBe(true);
});

it("knows who admits guests and which nicknames are fine", () => {
  expect(admitsGuests({ visibility: "private" })).toBe(false);
  expect(admitsGuests({ visibility: "private", guests_allowed: null })).toBe(true);
  expect(admitsGuests({ visibility: "public", guests_allowed: null })).toBe(false);
  expect(admitsGuests({ visibility: "public", guests_allowed: true })).toBe(true);
  for (const name of ["Лёша", "a b"]) expect(GUEST_NAME.test(name)).toBe(true);
  for (const name of ["a", "@admin", "<i>x"]) expect(GUEST_NAME.test(name)).toBe(false);
});
