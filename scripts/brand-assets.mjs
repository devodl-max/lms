// Builds every brand asset the app, PDFs, emails and PWA use from the three source files in /brand-assets.
// Re-runnable: node scripts/brand-assets.mjs
//   1727017295704.(jfif|jpg)            iconic SSU building  -> public/brand/ssu-iconic-building*.{webp,jpg}
//   images.(jfif|jpg)                   campus front block   -> public/brand/ssu-campus*.{webp,jpg}
//   Gurudev-Sri-Sri-Ravi-Shankar.jpg    founder portrait     -> public/brand/founder-gurudev*.{webp,jpg}
// Also: PWA icons and favicon from an "SSU" text-mark, and a small JPEG for PDF headers.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "apps", "web", "package.json"));
const sharp = require("sharp");

const SRC = join(root, "brand-assets");
const OUT = join(root, "apps", "web", "public", "brand");
const ICONS = join(root, "apps", "web", "public", "icons");
const APP = join(root, "apps", "web", "src", "app");
[OUT, ICONS].forEach((d) => mkdirSync(d, { recursive: true }));

const pick = (...names) => {
  for (const n of names) for (const ext of [".jfif", ".jpg", ".jpeg", ".png", ".webp"]) if (existsSync(join(SRC, n + ext))) return join(SRC, n + ext);
  throw new Error(`missing source in brand-assets/: ${names.join(" | ")}`);
};
const building = pick("1727017295704", "ssu-iconic-building");
const campus = pick("images", "ssu-campus");
const founder = pick("Gurudev-Sri-Sri-Ravi-Shankar", "founder-gurudev");

// Palette derived from the building render (see docs/REVIEW_LOG.md, Stage 0).
const C = { terracotta: "#9A3B2E", terracottaDark: "#6E2A20", sand: "#EADBC4", cream: "#FBF6EE", dusk: "#24456F", lamp: "#E0A84A" };

async function both(img, name, width) {
  const p = sharp(img).resize({ width, withoutEnlargement: true });
  await p.clone().webp({ quality: 78 }).toFile(join(OUT, `${name}.webp`));
  await p.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(join(OUT, `${name}.jpg`));
}

const made = [];
async function variants(src, base, sizes, extract) {
  const input = extract ? await sharp(src).extract(extract).toBuffer() : src;
  const meta = await sharp(input).metadata();
  await both(input, base, meta.width); // full-size canonical name
  made.push(`${base}.{webp,jpg} ${meta.width}x${meta.height}`);
  for (const w of sizes.filter((s) => s < meta.width)) { await both(input, `${base}-${w}`, w); made.push(`${base}-${w}.{webp,jpg}`); }
}

// --- Iconic building: full portrait, a wide crop around the tiers + dome (for banners), and a square crop.
const bm = await sharp(building).metadata();
await variants(building, "ssu-iconic-building", [360, 540]);
const wideH = Math.round(bm.width * 9 / 16);
await variants(building, "ssu-iconic-building-wide", [480], { left: 0, top: Math.round(bm.height * 0.2), width: bm.width, height: wideH });
await variants(building, "ssu-iconic-building-square", [320], { left: 0, top: Math.round(bm.height * 0.18), width: bm.width, height: bm.width });

// --- Campus front block
await variants(campus, "ssu-campus", [480]);

// --- Founder: trim the cream rounded frame of the source graphic.
const fm = await sharp(founder).metadata();
const inset = Math.round(Math.min(fm.width, fm.height) * 0.085);
await variants(founder, "founder-gurudev", [400], { left: inset, top: inset, width: fm.width - inset * 2, height: fm.height - inset * 2 });

// --- PDF assets (read by apps/web/src/lib/pdf-branded.ts and passed to @ssu/pdf): building thumbnail + small logo.
await sharp(building).extract({ left: Math.round(bm.width * 0.1), top: Math.round(bm.height * 0.2), width: Math.round(bm.width * 0.8), height: Math.round(bm.width * 0.8) }).resize(240, 240).jpeg({ quality: 82 }).toFile(join(OUT, "pdf-building-thumb.jpg"));
await sharp(join(OUT, "ssu-logo.png")).resize(200, 200, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toFile(join(OUT, "pdf-logo.png"));
made.push("brand/pdf-building-thumb.jpg, brand/pdf-logo.png");

// --- Text-mark (no vector logo was supplied): "SSU" in a terracotta tile.
const mark = (size, { rounded = true, pad = 0 } = {}) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect x="${pad}" y="${pad}" width="${512 - pad * 2}" height="${512 - pad * 2}" rx="${rounded ? 112 : 0}" fill="${C.terracotta}"/>
  <rect x="${pad + 36}" y="${pad + 36}" width="${512 - pad * 2 - 72}" height="${512 - pad * 2 - 72}" rx="${rounded ? 84 : 0}" fill="none" stroke="${C.lamp}" stroke-width="10"/>
  <text x="256" y="300" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="196" font-weight="700" fill="${C.cream}" letter-spacing="6">SSU</text>
  <text x="256" y="372" text-anchor="middle" font-family="Georgia, serif" font-size="40" fill="${C.lamp}" letter-spacing="10">ONLINE</text>
</svg>`);
writeFileSync(join(OUT, "ssu-textmark.svg"), mark(512).toString());
for (const s of [192, 512]) await sharp(mark(512)).resize(s, s).png().toFile(join(ICONS, `icon-${s}.png`));
await sharp(mark(512, { rounded: false })).resize(512, 512).png().toFile(join(ICONS, "icon-maskable-512.png"));
await sharp(mark(512)).resize(64, 64).png().toFile(join(APP, "icon.png"));
await sharp(mark(512, { rounded: false })).resize(180, 180).png().toFile(join(APP, "apple-icon.png"));
made.push("icons/icon-192.png, icon-512.png, icon-maskable-512.png, app/icon.png, app/apple-icon.png, brand/ssu-textmark.svg");

// Open Graph card is rendered at request time by apps/web/src/app/opengraph-image.tsx so it always shows the current tagline.

console.log("Brand assets built:\n  " + made.join("\n  "));
