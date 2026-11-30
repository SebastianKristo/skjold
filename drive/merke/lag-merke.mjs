// Skjold Drive-merket: en mørk, avrundet flis med et skjold der toppen er en mappefane – skjoldet er mappen.
// Samme familie som Skjold Skriv og Skjold Notat (mørk flis, farge i hjørnet, lyse linjer, én aksentfarge).
// Aksenten er korall (#e0705a) fra Skjold-ringen.
//   node drive/merke/lag-merke.mjs        (bruker sharp fra drive/server/node_modules til PNG-ene)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const AKSENT = '#e0705a', LYS = '#f2f2ee';

// Motivet er tegnet i et 200-rutenett og skaleres til 1024.
const SKJOLD = 'M52 58 a8 8 0 0 1 8 -8 h26 a8 8 0 0 1 6.4 3.2 l6 8 h41.6 a8 8 0 0 1 8 8 v34 c0 26 -20 42 -48 52 c-28 -10 -48 -26 -48 -52 z';
const motiv = (strek, linjer, fyll = strek, fyllOp = 0.06) =>
  `<path d="${SKJOLD}" fill="${fyll}" fill-opacity="${fyllOp}" stroke="${strek}" stroke-opacity=".92" stroke-width="5" stroke-linejoin="round"/>` +
  `<path d="M76 92 h48 M76 110 h34" stroke="${linjer}" stroke-width="7" stroke-linecap="round"/>`;

const flis = (rx = 230) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${AKSENT}" stop-opacity=".38"/><stop offset=".55" stop-color="#18181a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient></defs>
<rect width="1024" height="1024" rx="${rx}" fill="#0b0b0c"/>
<rect width="1024" height="1024" rx="${rx}" fill="url(#g)"/>
${rx ? `<rect x="5" y="5" width="1014" height="1014" rx="${rx - 5}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="10"/>` : ''}
<g transform="scale(5.12)">${motiv(LYS, AKSENT)}</g>
</svg>`;

/** Flat utgave: bare motivet i én farge på gjennomsiktig bakgrunn (menylinje, systemstatusfelt, maler). */
const flat = (farge = LYS) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 40 120 120" width="120" height="120">
${motiv(farge, farge, farge, 0.12)}</svg>`;

const ordmerke = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${flis().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">Drive</text></svg>`;

const filer = {
  'skjold-drive-ikon.svg': flis(),
  'skjold-drive-ikon-flat.svg': flat(),
  'skjold-drive-ikon-flat-mork.svg': flat('#0b0b0c'),
  'skjold-drive-ordmerke-mork-bakgrunn.svg': ordmerke(false),
  'skjold-drive-ordmerke-lys-bakgrunn.svg': ordmerke(true),
};
for (const [n, s] of Object.entries(filer)) writeFileSync(join(D, n), s);
console.log(Object.keys(filer).join('\n'));

// PNG med sharp (fra drive/server). Mangler den, lages bare SVG-ene.
let sharp;
try {
  sharp = createRequire(join(D, '..', 'server', 'package.json'))('sharp');
} catch {
  console.log('Fant ikke sharp (kjør npm ci i drive/server). Lager bare SVG.');
}
if (sharp) {
  for (const size of [96, 128, 512, 1024]) {
    const f = `skjold-drive-${size}.png`;
    await sharp(Buffer.from(flis()), { density: 300 }).resize(size, size).png().toFile(join(D, f));
    console.log(f);
  }
  // Unraid-ikonet og app-ikoner uten runde hjørner (iOS og Android legger på sine egne).
  await sharp(Buffer.from(flis()), { density: 300 }).resize(512, 512).png().toFile(join(D, '..', '..', 'install', 'unraid', 'skjold-drive.png'));
  await sharp(Buffer.from(flis(0)), { density: 300 }).resize(1024, 1024).png().toFile(join(D, 'skjold-drive-app-ikon.png'));
  console.log('install/unraid/skjold-drive.png\nskjold-drive-app-ikon.png');
}
