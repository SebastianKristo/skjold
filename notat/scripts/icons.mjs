// Lager logo og app-ikoner for Skjold Notat fra Skjold-merket i src/brand.mjs.
// Bruk: node scripts/icons.mjs   (krever devDependency «sharp»)
// Filnavnene under assets/icons (Ark, Krystall, Marg) er interne navn som iOS/Android-prosjektet
// og eksisterende installasjoner bruker; bildene er Skjold-variantene Lys, Mørk og Gull.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { iconSvg, markSvg, logoSvg, COLORS } from '../src/brand.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = (p) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
const png = (svg, size, file) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(out(file));

// SVG-filer
fs.writeFileSync(out('public/favicon.svg'), iconSvg('b', { rounded: true, zoom: 1.25 }) + '\n');
fs.writeFileSync(out('assets/brand/skjold-merke-mork.svg'), markSvg(COLORS.paper, COLORS.goldDark) + '\n');
fs.writeFileSync(out('assets/brand/skjold-merke-lys.svg'), markSvg(COLORS.ink, COLORS.goldDark) + '\n');
fs.writeFileSync(out('assets/brand/skjold-notat-ikon.svg'), iconSvg('b') + '\n');
fs.writeFileSync(out('assets/brand/skjold-notat-logo-mork.svg'), logoSvg({ bar: COLORS.paper, mid: COLORS.goldDark, text: COLORS.paper, gold: COLORS.gold }) + '\n');
fs.writeFileSync(out('assets/brand/skjold-notat-logo-lys.svg'), logoSvg({ bar: COLORS.ink, mid: COLORS.goldDark, text: COLORS.ink, gold: '#a87a1e' }) + '\n');

// Web / PWA
await png(iconSvg('b', { rounded: true, zoom: 1.25 }), 64, 'public/favicon.png');
await png(iconSvg('b', { rounded: false }), 180, 'public/apple-touch-icon.png');
await png(iconSvg('b', { rounded: true }), 192, 'public/icon-192.png');
await png(iconSvg('b', { rounded: true }), 512, 'public/icon-512.png');
await png(iconSvg('b', { rounded: false, zoom: 0.8 }), 512, 'public/icon-maskable-512.png');

// Electron (Mac): avrundet ikon med gjennomsiktige hjørner
await png(iconSvg('b', { rounded: true }), 1024, 'build/icon.png');

// Capacitor: kilde for @capacitor/assets (fylt firkant, merket innenfor trygg sone for adaptive ikoner)
await sharp(Buffer.from(iconSvg('b', { rounded: false, zoom: 0.8 }))).flatten({ background: COLORS.ink }).png().toFile(out('assets/icon-only.png'));

// Alternative appikoner (iOS 1024, Android 192)
for (const [k, name] of [['a', 'Ark'], ['b', 'Krystall'], ['c', 'Marg']]) {
  const bg = { a: COLORS.paper, b: COLORS.ink, c: COLORS.ink }[k];
  await sharp(Buffer.from(iconSvg(k, { rounded: false }))).flatten({ background: bg }).png().toFile(out(`assets/icons/${name}.png`));
  await sharp(Buffer.from(iconSvg(k, { rounded: false }))).resize(192, 192).flatten({ background: bg }).png().toFile(out(`assets/icons/android/${name.toLowerCase()}.png`));
}
console.log('Ikoner laget');
