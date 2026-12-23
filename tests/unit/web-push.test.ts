import { createPublicKey, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encryptPush,
  pushEndpoint,
  pushKeys,
  sendPush,
  vapidAuthorization,
} from "../../src/lib/server/web-push";
import { noticeText } from "../../src/lib/notices";
import { canOpenRoom, relativeTime } from "../../src/lib/events";

// The example of RFC 8291, section 5 and appendix A.
const browser = {
  p256dh:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const keys = {
  publicKey:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  subject: "https://katsodi.test",
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("web push", () => {
  it("encrypts exactly as the standard's example", () => {
    expect(
      encryptPush("When I grow up, I want to be a watermelon", browser, {
        privateKey: keys.privateKey,
        salt: "DGv6ra1nlYgDCS1FRnbzlw",
      }).toString("base64url"),
    ).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });
  it("signs a token the push service can verify", () => {
    const header = vapidAuthorization("https://fcm.googleapis.com", keys, 0);
    const [, token, key] = header.match(/^vapid t=(.+), k=(.+)$/)!;
    const [head, body, signature] = token.split(".");
    expect(key).toBe(keys.publicKey);
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 43200,
      sub: keys.subject,
    });
    const point = Buffer.from(keys.publicKey, "base64url");
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${head}.${body}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
    ).toBe(true);
  });
  it("calls only browsers' own push services", async () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/x",
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://web.push.apple.com/x",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
    ])
      expect(pushEndpoint(url)?.href).toBe(url);
    for (const url of [
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evil.example/fcm.googleapis.com",
      "https://169.254.169.254/latest",
      "https://a@fcm.googleapis.com/x",
      7,
    ])
      expect(pushEndpoint(url)).toBeNull();
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(
      await sendPush({ ...browser, endpoint: "https://localhost/x" }, "{}", 60, keys),
    ).toBe("gone");
    expect(fetched).not.toHaveBeenCalled();
  });
  it("tells a gone browser from a failure", async () => {
    const answers = [201, 410, 404, 500];
    vi.stubGlobal("fetch", async () => new Response(null, { status: answers.shift()! }));
    const send = () =>
      sendPush({ ...browser, endpoint: "https://fcm.googleapis.com/x" }, "{}", 60, keys);
    expect([await send(), await send(), await send(), await send()]).toEqual([
      "sent",
      "gone",
      "gone",
      "failed",
    ]);
  });
  it("is off without a complete key pair", () => {
    vi.stubEnv("WEB_PUSH_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("WEB_PUSH_PRIVATE_KEY", "");
    vi.stubEnv("WEB_PUSH_SUBJECT", "https://katsodi.test");
    expect(pushKeys()).toBeNull();
    vi.stubEnv("WEB_PUSH_PRIVATE_KEY", keys.privateKey);
    expect(pushKeys()).toEqual(keys);
  });
});

it("says what a notice is about in the reader's language", () => {
  const event = "20000000-0000-4000-8000-000000000001";
  expect(
    noticeText({ kind: "event_soon", data: { event_id: event, title: "Аркейн" } }, "ru"),
  ).toMatchObject({ body: expect.stringContaining("Аркейн"), url: `/events/${event}` });
  const invite = noticeText(
    { kind: "room_invite", data: { from_name: "Sasha", room_name: "Movies" } },
    "en",
  );
  expect(invite.title + invite.body).toMatch(/Sasha.*Movies/);
  expect(invite.url).toBe("/notifications");
});

it("knows when a room may open and how far an event is", () => {
  const start = "2026-12-24T20:00:00.000Z",
    at = Date.parse(start);
  expect([-31, -30, 180, 181].map((m) => canOpenRoom(start, at + m * 60000))).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(relativeTime(start, at - 20 * 60000, "en")).toBe("in 20 minutes");
  expect(relativeTime(start, at - 3 * 3600000, "ru")).toBe("через 3 часа");
  expect(relativeTime(start, at - 50 * 3600000, "en")).toBe("in 2 days");
});
