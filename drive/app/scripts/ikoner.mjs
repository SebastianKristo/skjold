// Lager app-ikonet, det adaptive Android-ikonet, splash og favicon for Skjold Drive.
//   npm run icons
//
// Kilden er logoen i drive/merke/ (lages separat):
//   ../merke/skjold-drive-ikon-1024.png  → assets/icon.png (iOS og Expo) og favicon
//   ../merke/skjold-drive-ikon-flat.svg  → forgrunnen i det adaptive Android-ikonet, og splash
// Finnes de ikke ennå, lages en midlertidig plassholder i Skjold-farger (samme tegning som DriveMark i src/components/Brand.tsx).
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
const MERKE = join(ROOT, '..', 'merke');
const PNG = join(MERKE, 'skjold-drive-ikon-1024.png');
const FLAT = join(MERKE, 'skjold-drive-ikon-flat.svg');
mkdirSync(OUT, { recursive: true });

const BG = '#0b0b0c';
const FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];
const grad = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${FARGER.map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/>`).join('')}</linearGradient>`;
// Tre lagdelte ark (64×64-rutenett), mørke på gradienten.
const ark = `<path d="M17 25.5 32 18l15 7.5-15 7.5z" fill="#0b0b0c" fill-opacity="0.88"/>
<path d="M17 32.5 32 40l15-7.5" stroke="#0b0b0c" stroke-opacity="0.7" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M17 39.5 32 47l15-7.5" stroke="#0b0b0c" stroke-opacity="0.5" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Hele ikonet: gradient i full flate (iOS legger på hjørnene selv, og ikonet kan ikke være gjennomsiktig). */
const ikon = (rx = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="1024" height="1024"><defs>${grad}</defs><rect width="64" height="64" rx="${rx}" fill="url(#g)"/><g transform="translate(32 32) scale(1.25) translate(-32 -32.5)">${ark}</g></svg>`;
/** Flisen alene på gjennomsiktig bakgrunn, `scale` av flaten (Android-forgrunn og splash). */
const flis = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="1024" height="1024"><defs>${grad}</defs><g transform="translate(32 32) scale(${scale}) translate(-32 -32)"><rect x="2" y="2" width="60" height="60" rx="16" fill="url(#g)"/>${ark}</g></svg>`;

const svg = (s) => sharp(Buffer.from(s), { density: 384 });
const merkePng = existsSync(PNG);
const merkeFlat = existsSync(FLAT);

async function lag(input, size, file, { bg } = {}) {
  let img = input.resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (bg) img = img.flatten({ background: bg });
  await img.png().toFile(join(OUT, file));
  console.log(`assets/${file}`);
}

/** Legg en kilde midt på en gjennomsiktig flate, med `frac` av bredden (sikker sone). */
async function midt(src, frac) {
  const inner = Math.round(1024 * frac);
  const buf = await src.resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: buf, gravity: 'center' }]);
}

const flat = merkeFlat ? () => sharp(readFileSync(FLAT), { density: 384 }) : null;

await lag(merkePng ? sharp(PNG) : svg(ikon()), 1024, 'icon.png', { bg: BG });
// Android: forgrunnen må holde seg innenfor den sikre sonen (ca. 66 % av flaten).
await lag(flat ? await midt(flat(), 0.6) : svg(flis(0.6)), 1024, 'adaptive-icon.png');
await lag(flat ? await midt(flat(), 0.8) : svg(flis(0.8)), 1024, 'splash-icon.png');
await lag(merkePng ? sharp(PNG) : svg(ikon(14)), 96, 'favicon.png');

if (!merkePng || !merkeFlat) {
  console.log('\nMerk: fant ikke logoen i drive/merke/ (skjold-drive-ikon-1024.png og -flat.svg). Brukte plassholderen.');
  console.log('Kjør «npm run icons» igjen når logoen er lagt inn.');
}
