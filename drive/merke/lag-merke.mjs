// Skjold Drive-merket: en avrundet flis med Skjold-gradienten (gull, korall, magenta, blå, grønn) og tre ark som
// ligger lagvis oppå hverandre, med en mappe foran. Arkene er forskjøvet opp og til høyre, som en bunke man blar i.
//   node drive/merke/lag-merke.mjs        (bruker sharp fra drive/server/node_modules til PNG-ene)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];

// Motivet er tegnet i et 1024-rutenett. Arkene: bak, midt, mappe foran.
const ark = (fyll, op) => [
  `<rect x="330" y="214" width="420" height="500" rx="56" fill="${fyll}" fill-opacity="${op[0]}" transform="rotate(8 540 464)"/>`,
  `<rect x="300" y="262" width="420" height="500" rx="56" fill="${fyll}" fill-opacity="${op[1]}" transform="rotate(-4 510 512)"/>`,
].join('');
// Mappa: en flik oppe til venstre og en skrå kant, så den ikke ligner en vanlig mappe-emoji.
const mappe = (fyll, strek) => `<path d="M236 404c0-30 24-54 54-54h132c18 0 34 9 44 24l26 38h228c30 0 54 24 54 54v280c0 30-24 54-54 54H290c-30 0-54-24-54-54z" fill="${fyll}"/>
<path d="M300 520h300" stroke="${strek}" stroke-width="30" stroke-linecap="round"/><path d="M300 592h190" stroke="${strek}" stroke-width="30" stroke-linecap="round" stroke-opacity=".55"/>`;

const gradient = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${FARGER.map((f, i) => `<stop offset="${(i / (FARGER.length - 1)).toFixed(2)}" stop-color="${f}"/>`).join('')}</linearGradient>`;

const flis = (rx = 230) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs>${gradient}<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="1024" height="1024" rx="${rx}" fill="url(#g)"/>
<rect width="1024" height="1024" rx="${rx}" fill="url(#s)"/>
${ark('#0b0b0c', [0.22, 0.4])}
${mappe('#141415', '#f0c46a')}
</svg>`;

/** Flat utgave: bare motivet i én farge på gjennomsiktig bakgrunn (menylinje, systemstatusfelt, maler). */
const flat = (farge = '#f2f2ee') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="160 160 704 704" width="704" height="704">
${ark(farge, [0.35, 0.6])}
<mask id="m"><rect x="160" y="160" width="704" height="704" fill="#fff"/><path d="M300 520h300M300 592h190" stroke="#000" stroke-width="30" stroke-linecap="round"/></mask>
<g mask="url(#m)">${mappe(farge, 'none')}</g></svg>`;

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
