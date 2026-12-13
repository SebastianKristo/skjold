// Skjold Torden-merket: en sky av tre kapsler (samme runde streker som Skjold-merket) og et lyn i Skjold-gull under.
// Eget merke, ikke tegnet etter noen annen værtjeneste.
//   node torden/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
// Lager merket her, ikonene i appen (torden/public), Unraid-ikonet, flisen i appvelgeren og ikonet på produktsiden.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner, medId, indre } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');
const BG = ['#1e1c18', '#0b0b0c'];
const GULL = ['#F0C46A', '#D9A441'];
const SKY = ['#f4f2ec', '#bdb8ad'];
// Lynet (i et 100 × 100-rutenett).
const LYN = 'M56 4 22 58h22l-8 38 40-58H52l12-34Z';

/** Motivet i et S × S-felt med øvre venstre hjørne i (x, y). */
function motiv({ S, x = 0, y = 0, mork = true, id = 'm' }) {
  const k = S / 100;
  const p = (v) => +(v * k).toFixed(2);
  const sky = mork ? `url(#${id}s)` : '#3a3833';
  const defs = `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SKY[0]}"/><stop offset="1" stop-color="${SKY[1]}"/></linearGradient>` +
    `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GULL[0]}"/><stop offset="1" stop-color="${GULL[1]}"/></linearGradient>` +
    `<radialGradient id="${id}l" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${GULL[0]}" stop-opacity=".45"/><stop offset="1" stop-color="${GULL[0]}" stop-opacity="0"/></radialGradient>`;
  // Skyen: tre liggende kapsler, den midterste høyest.
  const kapsel = (cx, cy, b, h) => `<rect x="${p(cx - b / 2) + x}" y="${p(cy - h / 2) + y}" width="${p(b)}" height="${p(h)}" rx="${p(h / 2)}" fill="${sky}"/>`;
  const lyn = `<g transform="translate(${x + p(30)} ${y + p(40)}) scale(${+(k * 0.56).toFixed(4)})"><path d="${LYN}" fill="url(#${id}g)" stroke="${mork ? '#0b0b0c' : '#fff'}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/></g>`;
  const glød = mork ? `<ellipse cx="${x + p(58)}" cy="${y + p(70)}" rx="${p(34)}" ry="${p(30)}" fill="url(#${id}l)"/>` : '';
  return { defs, svg: glød + kapsel(38, 40, 52, 26) + kapsel(56, 30, 50, 30) + kapsel(56, 50, 76, 24) + lyn };
}

/** Flisen: motivet på en mørk flis med runde hjørner (rx 230), som de andre Skjold-flisene. */
export function ikon({ rund = true, skala = 1, str, id = '' } = {}) {
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const S = 860 * skala;
  const m = motiv({ S, x: 512 - S / 2, y: 512 - S / 2 - S * 0.06 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BG[0]}"/><stop offset="1" stop-color="${BG[1]}"/></linearGradient>${m.defs}</defs>` +
    `<rect width="1024" height="1024"${rund ? ' rx="230"' : ''} fill="url(#bg)"/>${m.svg}</svg>`;
  return medId(svg, id);
}

/** Bare motivet, uten flis. */
export function bareMerke({ mork = true, str } = {}) {
  const m = motiv({ S: 100, mork });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${str ? ` width="${str}" height="${str}"` : ''}><defs>${m.defs}</defs>${m.svg}</svg>`;
}

export const ordmerke = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${indre(ikon({ id: 'o' }))}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">Torden</text></svg>`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(join(R, 'torden/public/pwa'), { recursive: true });
  const filer = {
    'torden/merke/skjold-torden-ikon.svg': ikon({ str: 1024 }),
    'torden/merke/skjold-torden-merke.svg': bareMerke({ str: 120 }),
    'torden/merke/skjold-torden-merke-lys-bakgrunn.svg': bareMerke({ mork: false, str: 120 }),
    'torden/merke/skjold-torden-ordmerke-mork-bakgrunn.svg': ordmerke(false),
    'torden/merke/skjold-torden-ordmerke-lys-bakgrunn.svg': ordmerke(true),
    'torden/public/icon.svg': ikon().replace('>', '><title>Skjold Torden</title>'),
    'torden/public/merke.svg': bareMerke(),
  };
  for (const [n, s] of Object.entries(filer)) { writeFileSync(join(R, n), s + '\n'); console.log(n); }
  const t = await tegner();
  const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
  for (const s of [192, 512, 1024]) await png(ikon(), s, `torden/merke/skjold-torden-${s}.png`);
  await png(ikon({ rund: false }), 1024, 'torden/merke/skjold-torden-app-ikon.png');
  await png(ikon(), 192, 'torden/public/pwa/ikon-192.png');
  await png(ikon(), 512, 'torden/public/pwa/ikon-512.png');
  await png(ikon({ rund: false, skala: 0.72 }), 512, 'torden/public/pwa/ikon-maskable-512.png');
  await png(ikon({ rund: false }), 180, 'torden/public/icon-180.png');
  await png(ikon(), 512, 'install/unraid/skjold-torden.png');
  await png(ikon(), 72, 'scripts/appvelger/logo/torden.png');
  await png(ikon(), 192, 'docs/produkter/img/torden-ikon.png');
  await t.lukk();
}
