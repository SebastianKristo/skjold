// Skjold Glimt-merket: en gyllen firetakket gnist (glimtet) med en liten grå gnist oppe til høyre, på en mørk flis
// med runde hjørner. Samme motiv som logoen Skjold Cloud viser for tjenesten (skjold-glimt), og samme familie som
// Drive, Kontor, Skriv og Notat (docs/produkter/logo/logoer.mjs): gradient, skygge og glans.
//   node glimt/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
// Lager merket her, ikonene i appen (glimt/public), Unraid-ikonet, flisen i appvelgeren og ikonet på produktsiden.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner, medId, indre } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');

const g = (id, a, b, v = true) => `<linearGradient id="${id}" x1="0" y1="0" x2="${v ? 0 : 1}" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const FELLES = `<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity=".45"/></filter><linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;

// Tegnet i 1024-rutenettet.
const stjerne = (x, y, r, k = 0.13) => {
  const a = r * k, b = r * 0.76;   // hvor smal midjen er, og hvor kurvene trekkes
  return `M${x},${y - r} C${x + a},${y - b + a * 2} ${x + b - a * 2},${y - a} ${x + r},${y} C${x + b - a * 2},${y + a} ${x + a},${y + b - a * 2} ${x},${y + r} ` +
    `C${x - a},${y + b - a * 2} ${x - b + a * 2},${y + a} ${x - r},${y} C${x - b + a * 2},${y - a} ${x - a},${y - b + a * 2} ${x},${y - r} Z`;
};
const GLIMT = stjerne(492, 548, 300);
const LITE = stjerne(770, 262, 104);

const BG = ['#1e1c18', '#0b0b0c'];
const DEFS = g('s1', '#ffe3a1', '#d9a441') + g('s2', '#c9c7c0', '#8b8b86');
const MOTIV = `<g filter="url(#sh)"><path d="${GLIMT}" fill="url(#s1)"/><path d="${GLIMT}" fill="url(#gl)"/></g>` +
  `<g filter="url(#sh)"><path d="${LITE}" fill="url(#s2)"/></g>`;

/** Flisen som SVG-tekst (samme valg som ikon() i logoer.mjs). */
export function ikon({ rund = true, bakgrunn = true, motiv = true, skala = 1, str, id = '' } = {}) {
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const t = +(512 - 512 * skala).toFixed(3);
  const m = skala === 1 ? MOTIV : `<g transform="translate(${t} ${t}) scale(${skala})">${MOTIV}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs>${FELLES}${DEFS}${g('bg', BG[0], BG[1])}</defs>` +
    (bakgrunn ? `<rect width="1024" height="1024"${rund ? ' rx="230"' : ''} fill="url(#bg)"/>` : '') + (motiv ? m : '') + '</svg>';
  return medId(svg, id);
}

/** Én farge på gjennomsiktig bakgrunn: den store og den lille gnisten. */
export const flat = (farge = '#f2f2ee', str) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="170 140 730 730"${str ? ` width="${str}" height="${str}"` : ''}>` +
  `<path d="${GLIMT}" fill="${farge}"/><path d="${LITE}" fill="${farge}" fill-opacity=".55"/></svg>`;

export const ordmerke = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${indre(ikon({ id: 'o' }))}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">Glimt</text></svg>`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const filer = {
    'glimt/merke/skjold-glimt-ikon.svg': ikon({ str: 1024 }),
    'glimt/merke/skjold-glimt-ikon-flat.svg': flat('#f2f2ee', 120),
    'glimt/merke/skjold-glimt-ikon-flat-mork.svg': flat('#0b0b0c', 120),
    'glimt/merke/skjold-glimt-ordmerke-mork-bakgrunn.svg': ordmerke(false),
    'glimt/merke/skjold-glimt-ordmerke-lys-bakgrunn.svg': ordmerke(true),
    'glimt/public/icon.svg': ikon().replace('>', '><title>Skjold Glimt</title>'),
    'glimt/public/merke-flat.svg': flat('#f0c46a'),
  };
  for (const [n, s] of Object.entries(filer)) { writeFileSync(join(R, n), s + '\n'); console.log(n); }

  const t = await tegner();
  const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
  for (const s of [192, 512, 1024]) await png(ikon(), s, `glimt/merke/skjold-glimt-${s}.png`);
  await png(ikon({ rund: false }), 1024, 'glimt/merke/skjold-glimt-app-ikon.png');
  // Appen (PWA): vanlige ikoner, maskerbart (Android legger på egen form, så motivet holdes i den trygge sonen) og Apple.
  await png(ikon(), 192, 'glimt/public/pwa/ikon-192.png');
  await png(ikon(), 512, 'glimt/public/pwa/ikon-512.png');
  await png(ikon({ rund: false, skala: 0.8 }), 512, 'glimt/public/pwa/ikon-maskable-512.png');
  await png(ikon({ rund: false }), 180, 'glimt/public/icon-180.png');
  await png(ikon(), 512, 'install/unraid/skjold-glimt.png');
  await png(ikon(), 72, 'scripts/appvelger/logo/glimt.png');
  await png(ikon(), 192, 'docs/produkter/img/glimt-ikon.png');
  await t.lukk();
}
