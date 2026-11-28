// node scripts/make-icons.mjs — makes the app's install icons from the logo (src/app/icon.svg) into public/icons/.
// Re-run it after changing the logo or the brand colour.
//   icon-192.png, icon-512.png   the normal icon (rounded square, transparent corners)
//   maskable-512.png             Android adaptive icon: full-bleed background, logo inside the 80% safe zone
//   apple-touch-icon.png (180)   iPhone home screen: full-bleed square (iOS rounds the corners itself)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const sharp = createRequire(path.join(root, "package.json"))("sharp");
const svg = fs.readFileSync(path.join(root, "src/app/icon.svg"), "utf8");
const out = path.join(root, "public/icons");
fs.mkdirSync(out, { recursive: true });

// The logo's background colour and its drawing (everything after the first <rect>), from the 32×32 artwork.
const bg = svg.match(/<rect[^>]*fill="([^"]+)"/)?.[1] ?? "#2d3a8c";
const art = svg.replace(/^[\s\S]*?<rect[^>]*\/>/, "").replace(/<\/svg>\s*$/, "");
const fullBleed = (scale) => {
  const s = 32 * scale, o = (32 - s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 32 32"><rect width="32" height="32" fill="${bg}"/><g transform="translate(${o} ${o}) scale(${scale})">${art}</g></svg>`;
};

const jobs = [
  ["icon-192.png", Buffer.from(svg), 192],
  ["icon-512.png", Buffer.from(svg), 512],
  ["maskable-512.png", Buffer.from(fullBleed(0.72)), 512],
  ["apple-touch-icon.png", Buffer.from(fullBleed(0.86)), 180],
];
for (const [name, input, size] of jobs) {
  await sharp(input, { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(out, name));
  console.log(`made public/icons/${name} (${size}×${size})`);
}
