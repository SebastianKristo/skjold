// Lager Skjold Skriv-ikonene (favicon, PWA, Tauri, Capacitor, Unraid) fra app-ikonet i merke/.
// Bruk: node tools/make-icons.mjs   (krever sharp, som ligger i devDependencies i roten)
// Tauri-ikonene (.icns, .ico og Windows-størrelsene) lages etterpå med Tauri sitt verktøy:
//   cd apps/desktop && npx tauri icon assets/icon.png        (macOS-varianten, gir icon.icns)
//   npx tauri icon assets/icon-flis.png -o /tmp/tauri-ikon  (flisen helt ut, til .ico og PNG-ene)
//   og kopier alt unntatt icon.icns fra /tmp/tauri-ikon til src-tauri/icons.
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BG = '#0b0b0c';

// Kilden er en flis på 200 × 200 med avrundede hjørner, gradient og en svak kant.
// Vi deler den i gradienten (defs), flisen (de to første rect-ene) og selve motivet.
const SRC = readFileSync(join(root, 'merke/skjold-skriv-ikon.svg'), 'utf8').trim();
const DEFS = SRC.match(/<defs>[\s\S]*?<\/defs>/)[0];
const TILE = SRC.slice(SRC.indexOf('>') + 1, SRC.lastIndexOf('</svg>')).trim();
const MOTIF = TILE.replace(DEFS, '').trim().replace(/^<rect[^>]*\/>\s*<rect[^>]*\/>/, '');
// Gradienten starter delvis gjennomsiktig øverst til venstre. I ikonene legger vi en mørk bunn under,
// så flisen ser lik ut på lys og mørk bakgrunn (dock, fanelinje, startskjerm).
const OPAQUE = TILE.replace(DEFS, `${DEFS}<rect width="200" height="200" rx="46" fill="${BG}"/>`);

const svg = (size, body, vb = '0 0 200 200') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${vb}">${body}</svg>`;
const scaled = (s, body) => `<g transform="translate(${100 - 100 * s} ${100 - 100 * s}) scale(${s})">${body}</g>`;

// Flisen slik den er tegnet (avrundede hjørner). scale < 1 gir luft rundt.
const tile = (size, s = 1) => svg(size, s === 1 ? OPAQUE : `${DEFS}${scaled(s, OPAQUE.replace(DEFS, ''))}`);
// Uten avrundede hjørner og uten kant, for steder der systemet runder selv (iOS, Android, maskable).
// Bunnen er ugjennomsiktig, og motivet krympes med m for å holde seg innenfor den trygge sonen.
const FLAT_BG = `<rect width="200" height="200" fill="${BG}"/><rect width="200" height="200" fill="url(#g)"/>`;
const flat = (size, m = 1) => svg(size, `${DEFS}${FLAT_BG}${scaled(m, MOTIF)}`);
const round = (size, m = 1) => svg(size, `${DEFS}<clipPath id="c"><circle cx="100" cy="100" r="100"/></clipPath><g clip-path="url(#c)">${FLAT_BG}</g>${scaled(m, MOTIF)}`);
const bgOnly = size => svg(size, `${DEFS}${FLAT_BG}`);
const motifOnly = (size, m) => svg(size, scaled(m, MOTIF));
// macOS: flisen med luft rundt, som Apples mal (824 av 1024 px).
const mac = size => tile(size, 824 / 1024);
// Splash: mørk bakgrunn med flisen i midten.
function splash(w, h) {
  const t = Math.min(w, h) * 0.28;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${BG}"/><g transform="translate(${(w - t) / 2} ${(h - t) / 2}) scale(${t / 200})">${OPAQUE}</g></svg>`;
}

async function png(s, file, { flatten = false } = {}) {
  let img = sharp(Buffer.from(s));
  if (flatten) img = img.flatten({ background: BG });
  await img.png().toFile(join(root, file));
  console.log('✓', file);
}

const W = 'apps/web/public', A = 'apps/mobile/android/app/src/main/res', I = 'apps/mobile/ios/App/App/Assets.xcassets';

// Merket: varianten uten avrundede hjørner ligger ved siden av kilden
writeFileSync(join(root, 'merke/skjold-skriv-ikon-flat.svg'), flat(200).replace(/ width="200" height="200"/, '') + '\n');

// Nett: favicon, apple-touch-icon og PWA-ikoner
writeFileSync(join(root, W, 'favicon.svg'), tile(200).replace(/ width="200" height="200"/, '') + '\n');
writeFileSync(join(root, W, 'skjold-skriv-ikon.svg'), SRC + '\n');
await png(tile(32), W + '/favicon-32.png');
await png(flat(180), W + '/apple-touch-icon.png', { flatten: true });
await png(tile(192), W + '/icon-192.png');
await png(tile(512), W + '/icon-512.png');
// Maskable: den trygge sonen er en sirkel med radius 40 % av bildet
await png(flat(512, 0.85), W + '/icon-maskable-512.png', { flatten: true });

// Desktop (Tauri): kildebildene
await png(mac(1024), 'apps/desktop/assets/icon.png');
await png(tile(1024), 'apps/desktop/assets/icon-flis.png');

// Mobil (Capacitor): kildebildene i apps/mobile/assets
await png(flat(1024), 'apps/mobile/assets/icon-only.png', { flatten: true });
await png(motifOnly(1024, 72 / 108), 'apps/mobile/assets/icon-foreground.png');
await png(bgOnly(1024), 'apps/mobile/assets/icon-background.png');
await png(splash(2732, 2732), 'apps/mobile/assets/splash.png');
await png(splash(2732, 2732), 'apps/mobile/assets/splash-dark.png');

// Android: ikoner per tetthet. Adaptive-ikonet er 108 dp: flisen tilsvarer de midterste 72 dp,
// så motivet holder seg innenfor den trygge sirkelen på 66 dp.
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, f] of Object.entries(DENS)) {
  await png(tile(48 * f), `${A}/mipmap-${d}/ic_launcher.png`);
  await png(round(48 * f, 0.85), `${A}/mipmap-${d}/ic_launcher_round.png`);
  await png(motifOnly(108 * f, 72 / 108), `${A}/mipmap-${d}/ic_launcher_foreground.png`);
  await png(bgOnly(108 * f), `${A}/mipmap-${d}/ic_launcher_background.png`);
}
const SPLASH = {
  drawable: [480, 320], 'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920]
};
for (const [d, [w, h]] of Object.entries(SPLASH)) await png(splash(w, h), `${A}/${d}/splash.png`);

// iOS: app-ikonet må være uten gjennomsiktighet, og systemet runder hjørnene selv
await png(flat(1024), `${I}/AppIcon.appiconset/AppIcon-512@2x.png`, { flatten: true });
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await png(splash(2732, 2732), `${I}/Splash.imageset/${f}`);

// Unraid-malen
await png(tile(256), 'deploy/unraid/icon.png');
