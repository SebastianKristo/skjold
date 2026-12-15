// Skjold Torden-merket (ny utgave 15.12.2026, tegnet av eieren): en blank, hvit sky foran en varm sol, på en klar
// himmel som går fra dyp blå øverst til lys himmelblå nederst. Eget merke, ikke tegnet etter noen annen værtjeneste eller vær-app.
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

// Fargene. Tegningen er i et rom på 100 × 100 og skaleres til 1024.
const HIMMEL = ['#0b4fd0', '#2aa8f2'];
const SOL = { glød: '#ffd34a', lys: '#fff07a', mork: '#ffb21a' };
const SKY = ['#ffffff', '#cfe6ff'];
const SKYGGE = '#06307f';
const LYS_SKY = ['#3a86ea', '#0b4fd0'];

// Skyen er en rund fot med tre bobler.
const SKYFORM = (fill) => `<rect x="22" y="56" width="58" height="20" rx="10" fill="${fill}"/><circle cx="38" cy="58" r="13" fill="${fill}"/>` +
  `<circle cx="55" cy="51" r="17" fill="${fill}"/><circle cx="70" cy="61" r="11" fill="${fill}"/>`;

/**
 * Motivet uten bakgrunn (1024 × 1024).
 *   lys:   utgaven for lys bakgrunn: skyen i blått, uten glød rundt solen
 *   skala: krymper motivet rundt midten (maskable-ikonet, der kantene kan bli klippet)
 */
function motiv({ lys = false, skala = 1 } = {}) {
  const defs = `<radialGradient id="sund" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="${SOL.lys}"/><stop offset="1" stop-color="${SOL.mork}"/></radialGradient>` +
    `<linearGradient id="cld" gradientUnits="userSpaceOnUse" x1="0" y1="34" x2="0" y2="78">` +
      `<stop offset="0" stop-color="${(lys ? LYS_SKY : SKY)[0]}"/><stop offset="1" stop-color="${(lys ? LYS_SKY : SKY)[1]}"/></linearGradient>` +
    `<filter id="bld" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>`;
  const flytt = skala === 1 ? '' : ` translate(50 50) scale(${skala}) translate(-50 -50)`;
  const svg = `<g transform="scale(10.24)${flytt}">` +
    (lys ? '' : `<circle cx="35" cy="35" r="23" fill="${SOL.glød}" opacity="0.22"/>`) +
    `<circle cx="35" cy="35" r="16" fill="url(#sund)"/>` +
    `<g filter="url(#bld)" opacity="${lys ? '0.18' : '0.35'}"><g transform="translate(0 3)">${SKYFORM(SKYGGE)}</g></g>` +
    SKYFORM('url(#cld)') + `</g>`;
  return { defs, svg };
}

const himmel = `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${HIMMEL[0]}"/>` +
  `<stop offset="1" stop-color="${HIMMEL[1]}"/></linearGradient>`;

/**
 * Flisen: motivet på himmelen.
 *   rund:  runde hjørner (rx 230) for web, Unraid og appvelgeren. Uten: helt ut i kantene (iOS runder selv).
 *   mac:   macOS-malen: flis på 824 × 824 midt i 1024, runde hjørner og myk skygge under.
 */
export function ikon({ rund = true, mac = false, str, id = '', skala = 1 } = {}) {
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const m = motiv({ skala });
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

/** Tonet utgave for iOS 18 og nyere: gråtoner på svart. Skyen er lysest, så den synes best i fargen brukeren velger. */
export function tonetIkon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>` +
    `<linearGradient id="t" gradientUnits="userSpaceOnUse" x1="0" y1="34" x2="0" y2="78"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d8d8d8"/></linearGradient></defs>` +
    `<rect width="1024" height="1024" fill="#000"/><g transform="scale(10.24)"><circle cx="35" cy="35" r="16" fill="#8a8a8a"/>` +
    `${SKYFORM('url(#t)')}</g></svg>`;
}

/** Bare motivet, uten flis (beskåret rundt solen og skyen). */
export function bareMerke({ mork = true, str } = {}) {
  const m = motiv({ lys: !mork });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 100 760 760"${str ? ` width="${str}" height="${str}"` : ''}><defs>${m.defs}</defs>${m.svg}</svg>`;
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
  await png(ikon({ rund: false, skala: 0.8 }), 512, 'torden/public/pwa/ikon-maskable-512.png', { opak: true });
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
