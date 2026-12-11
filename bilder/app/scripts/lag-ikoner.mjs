// Lager app-ikonene (PNG) av Skjold Bilder-merket «vifta» (samme geometri som bilder/merke/lag-merke.mjs).
//   npm run icons
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
mkdirSync(OUT, { recursive: true });

const FARGER = ['#7a8cff', '#5fb3a1', '#f0c46a', '#e0705a', '#b04a9a'];
const L = [46, 62, 74, 62, 46];
const vifte = (op = 0.88) => `<g transform="translate(0 41)">${L.map((l, i) =>
  `<rect x="-13" y="${-l}" width="26" height="${l + 4}" rx="13" fill="${FARGER[i]}" fill-opacity="${op}" transform="rotate(${(i - 2) * 36})"/>`).join('')}</g>`;

/** Mørk flis i full størrelse. Vifta fyller ca. 70 % av flaten, som andre bildeapper på hjemskjermen. (iOS legger på hjørnene selv, og ikonet kan ikke ha gjennomsiktighet). */
const flis = (scale = 7.4, rx = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#26262a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient></defs>
<rect width="1024" height="1024" rx="${rx}" fill="url(#g)"/>
<g transform="translate(512 ${512 - 10.8 * scale}) scale(${scale})">${vifte()}</g></svg>`;

/** Bare vifta på gjennomsiktig bakgrunn (Android-forgrunn og splash). `scale` styrer hvor stor den blir. */
const bar = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<g transform="translate(512 ${512 - 10.8 * scale}) scale(${scale})">${vifte()}</g></svg>`;

async function png(svg, size, file) {
  await sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(join(OUT, file));
  console.log(`assets/${file}`);
}

await png(flis(), 1024, 'icon.png');
// Android: forgrunnen må holde seg innenfor den sikre sonen (ca. 66 % av flaten).
await png(bar(4.8), 1024, 'adaptive-icon.png');
await png(bar(5.2), 1024, 'splash-icon.png');
await png(flis(7.4, 230), 96, 'favicon.png');
