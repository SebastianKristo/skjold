// Installasjonsvinduet i .dmg-filene for Mac: felles oppsett og tegning for alle Skjold-appene.
// Mørk flate (#0B0B0C) med svak gull-glød, Skjold-merket diskret øverst til venstre, en gullpil fra appen til
// Programmer-mappen og teksten «Dra <app> til Programmer». Fontene er Sora og IBM Plex Mono.
//
// OPPSETT er målene i punkter. Bruk de samme tallene i byggeoppsettet til appen:
//   electron-builder: dmg.window { width, height }, dmg.iconSize, dmg.iconTextSize, dmg.contents [{ x, y }]
//   Tauri:            bundle.macOS.dmg { windowSize, appPosition, applicationFolderPosition } (Tauri bruker alltid
//                     ikon 128 og tekst 16, derfor de samme tallene her)
//   dmgbuild:         docs/produkter/dmg/dmgbuild.py leser oppsett.json (lages av lag-dmg-bakgrunner.mjs)
// Koordinatene til ikonene er midtpunktet. Finder tar tittellinjen (ca. 28 pt) av vinduets høyde, og har brukeren slått
// på fanelinje, stilinje og statuslinje i Finder, forsvinner rundt 125 pt til. Derfor står alt viktig (ikonene, navnene
// og teksten) i de øverste 330 punktene, og resten av bildet er bare flate.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const R = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const OPPSETT = {
  bredde: 660,
  hoyde: 460,
  ikon: 128,
  tekst: 16,
  app: { x: 180, y: 156 },
  programmer: { x: 480, y: 156 },
  // Valgfri LES MEG.txt (Bifrost: hva den bygger på) øverst til høyre, unna pila og teksten
  lesmeg: { x: 596, y: 56 },
};

const GULL = '#D9A441';
const GULL_LYS = '#F0C46A';
const BG = '#0B0B0C';

const font = (navn, vekt, fil) =>
  `@font-face{font-family:'${navn}';font-weight:${vekt};src:url(data:font/woff2;base64,${readFileSync(join(R, fil)).toString('base64')}) format('woff2')}`;
/** Fontene som CSS (lagt inn i SVG-en, så tegningen ikke trenger noe installert). */
export const FONTER = () => [
  font('Sora', 400, 'kontor/tema/fonter/sora-latin-400-normal.woff2'),
  font('Sora', 600, 'kontor/tema/fonter/sora-latin-600-normal.woff2'),
  font('IBM Plex Mono', 500, 'kontor/tema/fonter/ibm-plex-mono-latin-500-normal.woff2'),
].join('');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Skjold-merket fra den offisielle tegningen (media/brand/logo/skjold-merke-mork-bakgrunn.svg): hvite stolper og
 * én gull stolpe i midten. Lagt inn uendret, bare plassert og skalert (b = bredden i punkter).
 */
const MERKE = readFileSync(join(R, 'media/brand/logo/skjold-merke-mork-bakgrunn.svg'), 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '');
const merke = (x, y, b) => `<svg x="${x}" y="${y}" width="${b}" height="${(b * 117.65 / 169.12).toFixed(2)}" viewBox="0 0 169.12 117.65">${MERKE}</svg>`;

/**
 * Bakgrunnen som SVG (bredde × hoyde punkter, viewBox i punkter; tegn den i 1x og 2x).
 *   navn   appens navn slik det står i teksten («Skjold Notat»)
 *   hint   en kort linje under (f.eks. «Første gang: høyreklikk › Åpne»), eller tom
 */
export function bakgrunn(navn, { hint = 'Første gang: høyreklikk på appen › Åpne', fonter = FONTER() } = {}) {
  const { bredde: W, hoyde: H, ikon, app, programmer } = OPPSETT;
  const y = app.y;
  // Pilen: en slank bue over midten, fra kanten av app-ikonet til kanten av mappen
  const x1 = app.x + ikon / 2 + 22;
  const x2 = programmer.x - ikon / 2 - 22;
  const topp = y - 30;
  const bue = `M${x1},${y} C${x1 + 50},${topp} ${x2 - 50},${topp} ${x2},${y}`;
  // Pilspissen følger retningen bue har i enden (fra kontrollpunktet ned mot x2,y)
  const vinkel = Math.atan2(y - topp, 50) * 180 / Math.PI;
  const spiss = `<g transform="translate(${x2} ${y}) rotate(${vinkel.toFixed(2)})"><path d="M-11,-6.5 L0,0 L-11,6.5" fill="none" stroke="${GULL_LYS}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  // Under navnene på ikonene (ikon / 2 + ca. 22 pt), med plass til streken over
  const tekstY = y + 134;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<style>${fonter}</style>
<radialGradient id="glod" cx="${W * 0.62}" cy="${-H * 0.18}" r="${W * 0.62}" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="${GULL}" stop-opacity=".30"/><stop offset=".45" stop-color="${GULL}" stop-opacity=".09"/><stop offset="1" stop-color="${GULL}" stop-opacity="0"/>
</radialGradient>
<radialGradient id="varme" cx="${W * 0.08}" cy="${H * 1.1}" r="${W * 0.5}" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#3a2a10" stop-opacity=".55"/><stop offset="1" stop-color="#3a2a10" stop-opacity="0"/>
</radialGradient>
<linearGradient id="flate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121214"/><stop offset="1" stop-color="${BG}"/></linearGradient>
<radialGradient id="plass" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffffff" stop-opacity=".055"/><stop offset=".7" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
<linearGradient id="pil" x1="${x1}" y1="0" x2="${x2}" y2="0" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="${GULL}" stop-opacity="0"/><stop offset=".35" stop-color="${GULL}" stop-opacity=".85"/><stop offset="1" stop-color="${GULL_LYS}"/>
</linearGradient>
<linearGradient id="strek" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${GULL}" stop-opacity="0"/><stop offset=".5" stop-color="${GULL}" stop-opacity=".55"/><stop offset="1" stop-color="${GULL}" stop-opacity="0"/></linearGradient>
<filter id="slor" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#flate)"/>
<rect width="${W}" height="${H}" fill="url(#varme)"/>
<rect width="${W}" height="${H}" fill="url(#glod)"/>
<circle cx="${app.x}" cy="${y}" r="${ikon * 0.86}" fill="url(#plass)"/>
<circle cx="${programmer.x}" cy="${y}" r="${ikon * 0.86}" fill="url(#plass)"/>
${merke(28, 26, 22)}
<text x="60" y="38.5" font-family="'IBM Plex Mono', monospace" font-weight="500" font-size="10.5" letter-spacing="3.2" fill="#f2f2ee" fill-opacity=".86">SKJOLD</text>
<path d="${bue}" fill="none" stroke="${GULL}" stroke-opacity=".45" stroke-width="6" filter="url(#slor)"/>
<path d="${bue}" fill="none" stroke="url(#pil)" stroke-width="2.4" stroke-linecap="round"/>
${spiss}
<rect x="${W / 2 - 90}" y="${tekstY - 30}" width="180" height="1" fill="url(#strek)"/>
<text x="${W / 2}" y="${tekstY}" text-anchor="middle" font-family="Sora, sans-serif" font-weight="600" font-size="19" letter-spacing="-0.2" fill="#f2f2ee">Dra <tspan fill="${GULL_LYS}">${esc(navn)}</tspan> til Programmer</text>
${hint ? `<text x="${W / 2}" y="${tekstY + 26}" text-anchor="middle" font-family="'IBM Plex Mono', monospace" font-weight="500" font-size="10.5" letter-spacing="1.2" fill="#77776f">${esc(hint.toUpperCase())}</text>` : ''}
</svg>`;
}

/**
 * Forhåndsvisning (ikke i .dmg-en): bakgrunnen med app-ikonet og en enkel mappe tegnet på plass, med navnene under,
 * og et vindu rundt med tittellinje. `ikonPng` er en PNG (Buffer) av app-ikonet.
 */
export function forhandsvisning(navn, ikonPng, { volum = navn, hint, lesmeg = false } = {}) {
  const { bredde: W, hoyde: H, ikon, app, programmer } = OPPSETT;
  const T = 28;
  const s = ikon;
  const mappe = (cx, cy) => {
    const x = cx - s / 2, y = cy - s * 0.36, b = s, h = s * 0.74;
    return `<g><path d="M${x + 6},${y + 8} h${b * 0.34} l8,9 h${b * 0.66 - 22} q6,0 6,6 v${h - 14} q0,6 -6,6 h${-b + 12} q-6,0 -6,-6 v${-h + 2} q0,-7 6,-7z" fill="#5b7fa8"/>` +
      `<rect x="${x}" y="${y + 18}" width="${b}" height="${h - 14}" rx="7" fill="#7ea6d3"/>` +
      `<path d="M${cx - 16},${cy + 2} l16,14 l16,-14 M${cx},${cy + 16} v-34" stroke="#4d6f96" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  };
  // Et enkelt dokumentikon for LES MEG.txt (bare i forhåndsvisningen)
  const { x: lx, y: ly } = OPPSETT.lesmeg;
  const dok = lesmeg ? `<path d="M${lx - 34},${ly - 46} h48 l20,20 v72 h-68z" fill="#f2f2ee"/><path d="M${lx + 14},${ly - 46} v20 h20" fill="#cfcfca"/>` +
    [0, 1, 2, 3].map((i) => `<rect x="${lx - 24}" y="${ly - 14 + i * 12}" width="${i == 3 ? 28 : 48}" height="4" rx="2" fill="#b9b9b3"/>`).join('') +
    `<text x="${lx}" y="${ly + s / 2 + 18}" text-anchor="middle" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="${OPPSETT.tekst}" fill="#f2f2ee">LES MEG.txt</text>` : '';
  const etikett = (cx, t) => `<text x="${cx}" y="${app.y + s / 2 + 18}" text-anchor="middle" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="${OPPSETT.tekst}" fill="#f2f2ee">${esc(t)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" rx="12" fill="#1d1d1f"/>
<svg x="0" y="${T}" width="${W}" height="${H - T}" viewBox="0 0 ${W} ${H - T}" overflow="hidden">${bakgrunn(navn, { hint }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}
<image href="data:image/png;base64,${ikonPng.toString('base64')}" x="${app.x - s / 2}" y="${app.y - s / 2}" width="${s}" height="${s}"/>
${mappe(programmer.x, programmer.y)}${dok}${etikett(app.x, navn)}${etikett(programmer.x, 'Programmer')}</svg>
<circle cx="20" cy="14" r="6" fill="#ff5f57"/><circle cx="40" cy="14" r="6" fill="#febc2e"/><circle cx="60" cy="14" r="6" fill="#28c840"/>
<text x="${W / 2}" y="18.5" text-anchor="middle" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="13" font-weight="600" fill="#c9c9c4">${esc(volum)}</text>
</svg>`;
}
