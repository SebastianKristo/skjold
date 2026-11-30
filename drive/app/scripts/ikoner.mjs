// Lager app-ikonet, det adaptive Android-ikonet, splash og favicon for Skjold Drive fra logoen i drive/merke/.
//   npm run icons
//
// Kildene (lages av drive/merke/lag-merke.mjs):
//   ../merke/skjold-drive-app-ikon.png  flisen uten runde hjørner → assets/icon.png (iOS og Android legger på sine egne)
//                                       og forgrunnen i det adaptive Android-ikonet (motivet ligger innenfor den sikre sonen)
//   ../merke/skjold-drive-1024.png      flisen med runde hjørner → splash og favicon
//   ../merke/skjold-drive-ikon.svg      samme flis som SVG (brukes hvis PNG-ene mangler)
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
const MERKE = join(ROOT, '..', 'merke');
const APP_IKON = join(MERKE, 'skjold-drive-app-ikon.png');
const FLIS = join(MERKE, 'skjold-drive-1024.png');
const SVG = join(MERKE, 'skjold-drive-ikon.svg');
mkdirSync(OUT, { recursive: true });

for (const f of [APP_IKON, FLIS, SVG]) {
  if (!existsSync(f)) {
    console.error(`Fant ikke ${f}. Lag logoen først: node drive/merke/lag-merke.mjs`);
    process.exit(1);
  }
}

const BG = '#0b0b0c';
const kilde = (f) => sharp(readFileSync(f), f.endsWith('.svg') ? { density: 384 } : {});
const tom = () => sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });

async function lag(input, size, file, { bg } = {}) {
  let img = input.resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (bg) img = img.flatten({ background: bg });
  await img.png().toFile(join(OUT, file));
  console.log(`assets/${file}`);
}

/** Legg en kilde midt på en gjennomsiktig flate, med `frac` av bredden. */
async function midt(f, frac) {
  const inner = Math.round(1024 * frac);
  const buf = await kilde(f).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return tom().composite([{ input: buf, gravity: 'center' }]).png();
}

// iOS (og Expo): ikonet kan ikke være gjennomsiktig.
await lag(kilde(APP_IKON), 1024, 'icon.png', { bg: BG });
// Android: hele flaten som forgrunn. Systemet klipper til sin form; motivet er innenfor den sikre sonen (66 %).
await lag(kilde(APP_IKON), 1024, 'adaptive-icon.png', { bg: BG });
// Splash: flisen med runde hjørner, litt luft rundt.
await lag(sharp(await (await midt(FLIS, 0.86)).toBuffer()), 1024, 'splash-icon.png');
// Favicon for web-eksporten.
await lag(kilde(SVG), 96, 'favicon.png');
