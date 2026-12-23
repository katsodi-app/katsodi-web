import "server-only";
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";

/** Keys for push to browsers (VAPID, RFC 8292); null when not configured. */
export function pushKeys() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY ?? "",
    privateKey = process.env.WEB_PUSH_PRIVATE_KEY ?? "",
    subject =
      process.env.WEB_PUSH_SUBJECT || process.env.NEXT_PUBLIC_APP_URL || "";
  return /^[A-Za-z0-9_-]{87}$/.test(publicKey) &&
    /^[A-Za-z0-9_-]{43}$/.test(privateKey) &&
    /^(mailto:|https:\/\/)/.test(subject)
    ? { publicKey, privateKey, subject }
    : null;
}
export type PushKeys = NonNullable<ReturnType<typeof pushKeys>>;

/**
 * The browsers' own push services. A subscription names the address this
 * server will call, so an address anywhere else is refused.
 */
const services = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^(web|api)\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
export function pushEndpoint(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 1024) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      services.some((service) => service.test(url.hostname))
      ? url
      : null;
  } catch {
    return null;
  }
}

const bytes = (value: string) => Buffer.from(value, "base64url");
const derive = (
  secret: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array | string,
  length: number,
) => Buffer.from(hkdfSync("sha256", secret, salt, info, length));

/** Encrypts a message for one browser (RFC 8291, aes128gcm). */
export function encryptPush(
  payload: string,
  browser: { p256dh: string; auth: string },
  // Fixed only by the test of the standard's own example.
  fixed?: { privateKey: string; salt: string },
): Buffer {
  const ours = createECDH("prime256v1");
  if (fixed) ours.setPrivateKey(bytes(fixed.privateKey));
  else ours.generateKeys();
  const theirs = bytes(browser.p256dh),
    mine = ours.getPublicKey(),
    salt = fixed ? bytes(fixed.salt) : randomBytes(16);
  const input = derive(
    ours.computeSecret(theirs),
    bytes(browser.auth),
    Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]),
    32,
  );
  const key = derive(input, salt, "Content-Encoding: aes128gcm\0", 16),
    nonce = derive(input, salt, "Content-Encoding: nonce\0", 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([
    salt,
    size,
    Buffer.from([mine.length]),
    mine,
    cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

/** Says who sends: a token for this push service, signed with our key. */
export function vapidAuthorization(
  audience: string,
  keys: PushKeys,
  now = Date.now(),
): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ typ: "JWT", alg: "ES256" })}.${encode({
    aud: audience,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: keys.subject,
  })}`;
  const point = bytes(keys.publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: keys.privateKey,
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
    },
  });
  const signature = sign("sha256", Buffer.from(token), {
    key,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return `vapid t=${token}.${signature}, k=${keys.publicKey}`;
}

/** "gone": the browser no longer exists, forget it. */
export async function sendPush(
  browser: { endpoint: string; p256dh: string; auth: string },
  payload: string,
  ttlSeconds: number,
  keys: PushKeys,
): Promise<"sent" | "gone" | "failed"> {
  const url = pushEndpoint(browser.endpoint);
  if (!url) return "gone";
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(url.origin, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(Math.max(0, Math.round(ttlSeconds))),
        Urgency: "high",
      },
      body: new Uint8Array(encryptPush(payload, browser)),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel();
    return response.ok
      ? "sent"
      : response.status === 404 || response.status === 410
        ? "gone"
        : "failed";
  } catch {
    return "failed";
  }
}
