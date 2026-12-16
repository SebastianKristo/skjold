// Lager logo og app-ikoner for Skjold Notat fra app-ikonet i src/brand.mjs (en notatblokk med blyant på en mørk
// Skjold-flis, i samme stil som Notat-ikonet i Skjold Ikoner).
// Kilden ligger i assets/brand/skjold-notat-ikon.svg (med PNG i 96, 128, 512 og 1024 px).
// Bruk: node scripts/icons.mjs   (trenger Playwright med Chromium, lokalt eller globalt: npm i -g playwright)
// Ikonene tegnes i Chromium (samme motor som i appen), og ikke med sharp.
// Filnavnene under assets/icons (Ark, Krystall, Marg) er interne navn som iOS/Android-prosjektet
// og eksisterende installasjoner bruker; bildene er variantene Lys (Ark), Standard (Krystall) og Gull (Marg).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner } from '../assets/brand/logoer.mjs';
import { iconSvg, markSvg, logoSvg, COLORS, ICON_VARIANTS } from '../src/brand.mjs';

// Flisens farge i standardikonet (hvit). Ikoner uten runde hjørner fylles helt med den, uten gjennomsiktighet.
const BASE = ICON_VARIANTS.b.base;

// macOS-rutenettet: flisen er 824 px i et 1024 px-bilde, med skygge
export async function macIcon(file) {
  const { default: sharp } = await import('sharp');
  const tile = await sharp(file).resize(824, 824).png().toBuffer();
  const shadow = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect x="100" y="110" width="824" height="824" rx="185" fill="black" fill-opacity=".3"/></svg>') }])
    .blur(18).png().toBuffer();
  fs.writeFileSync(file, await sharp(shadow).composite([{ input: tile, top: 100, left: 100 }]).png().toBuffer());
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = (p) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
const t = await tegner();
const png = (svg, size, file, flatten) => t.png(svg, size, out(file), { fyll: flatten });
const bare = svg => svg.replace(/ width="\d+" height="\d+"/, '') + '\n';
// Splash: mørk bakgrunn med flisen i midten
const splash = s => {
  const t = s * 0.28, o = (s - t) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><rect width="${s}" height="${s}" fill="${COLORS.ink}"/>` +
    `<svg x="${o}" y="${o}" width="${t}" height="${t}" viewBox="0 0 1024 1024">${iconSvg('b').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></svg>`;
};

// SVG-filer
fs.writeFileSync(out('assets/brand/skjold-notat-ikon.svg'), iconSvg('b') + '\n');
fs.writeFileSync(out('public/favicon.svg'), bare(iconSvg('b')));
fs.writeFileSync(out('assets/brand/skjold-notat-ikon-flat.svg'), bare(iconSvg('b', { rounded: false })));
fs.writeFileSync(out('assets/brand/skjold-merke-mork.svg'), markSvg(COLORS.paper, COLORS.goldDark) + '\n');
fs.writeFileSync(out('assets/brand/skjold-merke-lys.svg'), markSvg(COLORS.ink, COLORS.goldDark) + '\n');
fs.writeFileSync(out('assets/brand/skjold-notat-logo-mork.svg'), logoSvg({ text: COLORS.paper, gold: COLORS.gold }) + '\n');
fs.writeFileSync(out('assets/brand/skjold-notat-logo-lys.svg'), logoSvg({ text: COLORS.ink, gold: '#a87a1e' }) + '\n');

// Merket i fire størrelser
for (const s of [96, 128, 512, 1024]) await png(iconSvg('b'), s, `assets/brand/skjold-notat-ikon-${s}.png`);

// Web / PWA
await png(iconSvg('b'), 64, 'public/favicon.png');
await png(iconSvg('b', { rounded: false }), 180, 'public/apple-touch-icon.png', BASE);
await png(iconSvg('b'), 192, 'public/icon-192.png');
await png(iconSvg('b'), 512, 'public/icon-512.png');
// Maskable: den trygge sonen er en sirkel med radius 40 % av bildet
await png(iconSvg('b', { rounded: false, zoom: 0.8 }), 512, 'public/icon-maskable-512.png', BASE);

// Electron (Mac): flisen er 824 av 1024 px med en myk skygge under, som andre macOS-ikoner (ellers ser ikonet for stort ut i Dock)
await png(iconSvg('b'), 1024, 'build/icon.png');
await macIcon(out('build/icon.png'));

// Capacitor: kildene for @capacitor/assets. icon-only er hele ikonet (iOS og eldre Android);
// adaptive ikoner på Android får flisfargen som bakgrunn og notatblokken som forgrunn. Forgrunnen er 108 dp,
// og motivet holdes innenfor 66 dp (den trygge sirkelen), så det ikke beskjæres av noen maske.
await png(iconSvg('b', { rounded: false }), 1024, 'assets/icon-only.png', BASE);
await png(iconSvg('b', { bg: false, zoom: 66 / 108 }), 1024, 'assets/icon-foreground.png');
await png(iconSvg('b', { rounded: false, motif: false }), 1024, 'assets/icon-background.png', BASE);
await png(splash(2732), 2732, 'assets/splash.png');
await png(splash(2732), 2732, 'assets/splash-dark.png');
// iOS 18+: mørk utgave (den mørke flisen) og tonet utgave (gråtoner, systemet farger den)
await png(iconSvg('b', { rounded: false }), 1024, 'assets/icon-dark.png', BASE);
const graa = iconSvg('b', { rounded: false }).replace(/^(<svg[^>]*>)/, '$1<filter id="g"><feColorMatrix type="saturate" values="0"/></filter><g filter="url(#g)">').replace(/<\/svg>$/, '</g></svg>');
await png(graa, 1024, 'assets/icon-tinted.png', '#000');

// Alternative appikoner (iOS 1024, Android 192), uten gjennomsiktighet
for (const [k, name] of [['a', 'Ark'], ['b', 'Krystall'], ['c', 'Marg']]) {
  const bg = ICON_VARIANTS[k].base;
  await png(iconSvg(k, { rounded: false }), 1024, `assets/icons/${name}.png`, bg);
  await png(iconSvg(k, { rounded: false, zoom: 0.9 }), 192, `assets/icons/android/${name.toLowerCase()}.png`, bg);
}
await t.lukk();
console.log('Ikoner laget');
