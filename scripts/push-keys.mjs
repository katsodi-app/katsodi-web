// Makes the key pair for push notifications to browsers and adds it to
// .env.local, once. Prints no secret. Keep the pair: with a new one every
// browser has to agree again. Usage: npm run push:keys
import { createECDH } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const file = ".env.local";
const text = existsSync(file) ? readFileSync(file, "utf8") : "";
if (/^WEB_PUSH_PRIVATE_KEY=.+/m.test(text)) {
  console.log("Push keys are already in .env.local; nothing changed.");
  process.exit(0);
}
const pair = createECDH("prime256v1");
pair.generateKeys();
// A private key shorter than 32 bytes loses its leading zeros: pad it.
const secret = Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()]).subarray(-32);
appendFileSync(
  file,
  `${text && !text.endsWith("\n") ? "\n" : ""}WEB_PUSH_PUBLIC_KEY=${pair.getPublicKey("base64url")}\nWEB_PUSH_PRIVATE_KEY=${secret.toString("base64url")}\n`,
);
console.log(
  "Added WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY to .env.local. Restart the site; copy the same two values to the server's environment.",
);
