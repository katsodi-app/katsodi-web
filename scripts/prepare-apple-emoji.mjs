// Builds the Apple-style emoji set shared by the website, the desktop apps and
// Android from emoji-datasource-apple's 64px images (npm pack
// emoji-datasource-apple, then pass the unpacked "package" folder).
//
//   node scripts/prepare-apple-emoji.mjs <emoji-datasource-apple/package>
//
// Each image is named by its code points in lowercase hex joined by "-",
// without U+FE0F (variation selector 16), so text with or without the
// selector finds the same file: public/emoji/apple/2764.webp for ❤️.
import { readFile, readdir, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const [source] = process.argv.slice(2);
if (!source)
  throw new Error("Pass the unpacked emoji-datasource-apple folder.");
const images = path.join(source, "img/apple/64");
const pkg = JSON.parse(
  await readFile(path.join(source, "package.json"), "utf8"),
);
const out = path.resolve("public/emoji/apple");
const size = 48;

const key = (file) =>
  file
    .replace(/\.png$/, "")
    .split("-")
    .filter((cp) => cp !== "fe0f")
    .join("-");

const files = (await readdir(images)).filter((f) => f.endsWith(".png")).sort();
const seen = new Map();
for (const file of files) {
  const k = key(file);
  // Some sequences ship twice, with and without the selector: keep the
  // fully qualified image.
  if (seen.has(k) && !file.includes("fe0f")) continue;
  seen.set(k, file);
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
let bytes = 0;
const queue = [...seen];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [k, file] = next;
      const data = await sharp(path.join(images, file))
        .resize(size, size)
        .webp({ quality: 80, alphaQuality: 90, effort: 6 })
        .toBuffer();
      bytes += data.length;
      await writeFile(path.join(out, `${k}.webp`), data);
    }
  }),
);
await writeFile(
  path.join(out, "NOTICE.txt"),
  [
    "Apple Color Emoji artwork",
    "",
    `${seen.size} images, ${size}px WebP, converted from ${pkg.name} ${pkg.version}`,
    `(${pkg.homepage || "https://github.com/iamcal/emoji-data"}).`,
    "The images are Apple Inc.'s artwork and are not covered by the",
    "Katsodi licence or by the MIT licence of the emoji-data project.",
    "They are shown so emoji look the same on every platform.",
    "",
  ].join("\n"),
);
console.log(`${seen.size} emoji, ${Math.round(bytes / 1024)} KB in ${out}`);
