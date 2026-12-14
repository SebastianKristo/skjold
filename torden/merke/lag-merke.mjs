// Skjold Torden-merket (desember 2026): en myk, blank sky foran en varm glød, og et lyn i Skjold-gull, på en himmel som
// går fra natt-indigo øverst til stormblått nederst. Eget merke, ikke tegnet etter noen annen værtjeneste eller vær-app.
//   node torden/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt, og Python 3 med Pillow)
// Lager merket her, ikonene i web-appen (torden/public), app-ikonene for iPhone, iPad og Mac (lys, mørk og tonet utgave),
// Unraid-ikonet, flisen i appvelgeren, ikonet på produktsiden og Torden-logoene i Skjold Cloud (skjold/app).
// Torden har sin egen fargerike himmel i stedet for den hvite flisen de andre appene har (eieren ville ha et fargerikt
// vær-ikon, 14.12.2026). Derfor er Torden ikke med i docs/produkter/logo/lag-hvite-ikoner.mjs.
// Etterpå: node scripts/appvelger/lag-appvelger.mjs (appvelgeren bruker scripts/appvelger/logo/torden.png).
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner, medId, indre } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');

// Fargene. Gull fra Skjold-merkevaren, himmelen er Tordens egen.
const HIMMEL = ['#16143F', '#232F78', '#3866B0'];
const GULL = { lys: '#FFEBB0', midt: '#F6CB6C', mork: '#D9A441', glød: '#FFC45E' };
const SKY = ['#FFFFFF', '#F1F4FC', '#AFC0E4'];
const STORMSKY = ['#4A5CA8', '#1E2560'];

// Formene, i 1024-rommet. Skyen er tre bobler på en rund fot. Lynet er et eget, bredt lyn.
const SKYFORM = (fill) => `<g fill="${fill}"><circle cx="392" cy="452" r="138"/><circle cx="574" cy="386" r="184"/>` +
  `<circle cx="742" cy="488" r="114"/><rect x="254" y="440" width="602" height="196" rx="98"/></g>`;
const LYN = 'M604 536 L414 796 H528 L470 966 L714 684 H590 L664 536 Z';
const GLANS = 'M604 536 L414 796 H446 L622 546 Z';
// Flytter motivet så det står midt i flisen, med luft rundt.
const PLASS = 'translate(512 520) scale(.9) translate(-555 -584)';

/**
 * Motivet uten bakgrunn (1024 × 1024).
 *   glød: den store, varme gløden bak skyen (av i bareMerke, der den ville blitt klippet)
 *   lys:  utgaven for lys bakgrunn: skyen i stormblått, lynet med hvit kant, ingen glød
 */
function motiv({ glød = true, lys = false } = {}) {
  const defs = `<linearGradient id="sky" x1="0" y1="202" x2="0" y2="636" gradientUnits="userSpaceOnUse">` +
      (lys ? `<stop offset="0" stop-color="${STORMSKY[0]}"/><stop offset="1" stop-color="${STORMSKY[1]}"/>`
        : `<stop offset="0" stop-color="${SKY[0]}"/><stop offset=".55" stop-color="${SKY[1]}"/><stop offset="1" stop-color="${SKY[2]}"/>`) +
      `</linearGradient>` +
    `<radialGradient id="glo" cx="724" cy="300" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFD27A" stop-opacity=".9"/>` +
      `<stop offset=".35" stop-color="#FFB547" stop-opacity=".42"/><stop offset=".7" stop-color="#FFB547" stop-opacity=".1"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="sol" cx="724" cy="292" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFF6D8"/><stop offset=".55" stop-color="#FFD983"/><stop offset="1" stop-color="#F0B04F"/></radialGradient>` +
    `<radialGradient id="kant" cx="760" cy="300" r="260" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFD27A" stop-opacity=".75"/><stop offset="1" stop-color="#FFD27A" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="lyn" x1="0" y1="536" x2="0" y2="966" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${GULL.lys}"/><stop offset=".4" stop-color="${GULL.midt}"/><stop offset="1" stop-color="${GULL.mork}"/></linearGradient>` +
    `<filter id="skygge" x="-20%" y="-20%" width="140%" height="170%"><feDropShadow dx="0" dy="28" stdDeviation="34" flood-color="${lys ? '#1E2560' : '#0A0C30'}" flood-opacity="${lys ? '.25' : '.4'}"/></filter>` +
    `<filter id="uskarp" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="22"/></filter>` +
    `<filter id="uskarp2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>` +
    `<clipPath id="skyklipp">${SKYFORM('#000')}</clipPath>`;
  const svg = `<g transform="${PLASS}">` +
    (glød && !lys ? `<circle cx="724" cy="300" r="300" fill="url(#glo)"/>` : '') +
    `<circle cx="724" cy="292" r="112" fill="url(#sol)"${lys ? '' : ' filter="url(#uskarp2)"'}/>` +
    `<g filter="url(#skygge)">${SKYFORM('url(#sky)')}</g>` +
    (lys ? '' : `<g clip-path="url(#skyklipp)"><circle cx="760" cy="300" r="260" fill="url(#kant)"/>` +
      `<ellipse cx="560" cy="660" rx="330" ry="90" fill="#8EA3D6" opacity=".35" filter="url(#uskarp)"/></g>` +
      `<path d="${LYN}" fill="${GULL.glød}" opacity=".75" stroke="${GULL.glød}" stroke-width="30" filter="url(#uskarp)"/>`) +
    (lys ? `<path d="${LYN}" fill="url(#lyn)" stroke="#fff" stroke-width="40" stroke-linejoin="round" paint-order="stroke"/>` : '') +
    `<path d="${LYN}" fill="url(#lyn)" stroke="url(#lyn)" stroke-width="24" stroke-linejoin="round"/>` +
    `<path d="${GLANS}" fill="#fff" opacity=".45" stroke="#fff" stroke-opacity=".45" stroke-width="6" stroke-linejoin="round"/></g>`;
  return { defs, svg };
}

const himmel = `<linearGradient id="bg" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${HIMMEL[0]}"/>` +
  `<stop offset=".5" stop-color="${HIMMEL[1]}"/><stop offset="1" stop-color="${HIMMEL[2]}"/></linearGradient>`;

/**
 * Flisen: motivet på himmelen.
 *   rund:  runde hjørner (rx 230) for web, Unraid og appvelgeren. Uten: helt ut i kantene (iOS runder selv).
 *   mac:   macOS-malen: flis på 824 × 824 midt i 1024, runde hjørner og myk skygge under.
 */
export function ikon({ rund = true, mac = false, str, id = '' } = {}) {
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const m = motiv();
  let svg;
  if (mac) {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs>${himmel}${m.defs}` +
      `<filter id="macskygge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>` +
      `<clipPath id="macflis"><rect width="1024" height="1024" rx="230"/></clipPath></defs>` +
      `<rect x="100" y="110" width="824" height="824" rx="185" fill="#000" opacity=".3" filter="url(#macskygge)"/>` +
      `<g transform="translate(100 100) scale(${824 / 1024})"><g clip-path="url(#macflis)"><rect width="1024" height="1024" fill="url(#bg)"/>${m.svg}</g></g></svg>`;
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs>${himmel}${m.defs}` +
      (rund ? `<clipPath id="flis"><rect width="1024" height="1024" rx="230"/></clipPath>` : '') + `</defs>` +
      `<g${rund ? ' clip-path="url(#flis)"' : ''}><rect width="1024" height="1024" fill="url(#bg)"/>${m.svg}</g></svg>`;
  }
  return medId(svg, id);
}

/** Mørk utgave for iOS 18 og nyere: motivet på gjennomsiktig bakgrunn (iOS legger på sin egen mørke bakgrunn). */
export function morkIkon() {
  const m = motiv();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${m.defs}</defs>${m.svg}</svg>`;
}

/** Tonet utgave for iOS 18 og nyere: gråtoner på svart. Lynet er lysest, så det er det som synes best i fargen brukeren velger. */
export function tonetIkon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>` +
    `<linearGradient id="t" x1="0" y1="202" x2="0" y2="636" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9c9c9c"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient></defs>` +
    `<rect width="1024" height="1024" fill="#000"/><g transform="${PLASS}">${SKYFORM('url(#t)')}` +
    `<path d="${LYN}" fill="#fff" stroke="#000" stroke-width="44" stroke-linejoin="round" paint-order="stroke"/>` +
    `<path d="${LYN}" fill="#fff" stroke="#fff" stroke-width="20" stroke-linejoin="round"/></g></svg>`;
}

/** Bare motivet, uten flis (beskåret rundt skyen og lynet). */
export function bareMerke({ mork = true, str } = {}) {
  const m = motiv({ glød: false, lys: !mork });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="132 128 760 760"${str ? ` width="${str}" height="${str}"` : ''}><defs>${m.defs}</defs>${m.svg}</svg>`;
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
  const utenAlfa = [];
  const png = async (svg, str, fil, { opak = false } = {}) => {
    await t.png(svg, str, join(R, fil));
    if (opak) utenAlfa.push(join(R, fil));
    console.log(fil);
  };
  for (const s of [192, 512, 1024]) await png(ikon(), s, `torden/merke/skjold-torden-${s}.png`);
  await png(ikon({ rund: false }), 1024, 'torden/merke/skjold-torden-app-ikon.png', { opak: true });
  // Web-appen (PWA). Maskable: hele flaten er himmel, og motivet holder seg inne i den trygge sirkelen.
  await png(ikon(), 192, 'torden/public/pwa/ikon-192.png');
  await png(ikon(), 512, 'torden/public/pwa/ikon-512.png');
  await png(ikon({ rund: false }), 512, 'torden/public/pwa/ikon-maskable-512.png', { opak: true });
  await png(ikon({ rund: false }), 180, 'torden/public/icon-180.png', { opak: true });
  // iPhone og iPad: lys (uten alfa), mørk (gjennomsiktig) og tonet (uten alfa).
  const I = 'torden/apps/apple/Torden/Resources/TordenAssets.xcassets';
  await png(ikon({ rund: false }), 1024, `${I}/AppIcon.appiconset/icon-1024.png`, { opak: true });
  await png(morkIkon(), 1024, `${I}/AppIcon.appiconset/icon-1024-dark.png`);
  await png(tonetIkon(), 1024, `${I}/AppIcon.appiconset/icon-1024-tinted.png`, { opak: true });
  // Mac: macOS-malen (flis på 824 av 1024, med skygge).
  for (const [s, ganger] of [[16, 1], [16, 2], [32, 1], [32, 2], [128, 1], [128, 2], [256, 1], [256, 2], [512, 1], [512, 2]]) {
    await png(ikon({ mac: true }), s * ganger, `${I}/MacIcon.appiconset/icon_${s}x${s}${ganger === 2 ? '@2x' : ''}.png`);
  }
  await png(ikon(), 512, 'install/unraid/skjold-torden.png');
  await png(ikon(), 72, 'scripts/appvelger/logo/torden.png');
  await png(ikon(), 192, 'docs/produkter/img/torden-ikon.png');
  // Skjold Cloud (skjold/app): tjenestelogoen og produktkortet.
  await png(ikon(), 128, 'skjold/app/public/logo/tjenester/torden.png');
  await png(ikon(), 128, 'skjold/app/public/produkter/torden.png');
  await t.lukk();
  // Uten alfa (iOS krever det for app-ikonet), med Pillow.
  execFileSync('python3', ['-c', `import sys\nfrom PIL import Image\nfor f in sys.argv[1:]:\n    Image.open(f).convert('RGB').save(f, optimize=True)`, ...utenAlfa], { stdio: 'inherit' });
}
