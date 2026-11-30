// Skjold Drive-merket: tre mapper stablet i vifte, fra rust bak til korall foran, på en mørk flis.
// Tegningen ligger i docs/produkter/logo/logoer.mjs (felles for Drive, Kontor, Skriv og Notat).
//   node drive/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
// Lager merket her, web-ikonene (drive/web/public), app-ikonene (drive/app/assets) og Unraid-ikonet.
// Programikonene til skrivebordet lages etterpå av drive/desktop/scripts/ikoner.sh fra skjold-drive-1024.png.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ikon, flat, ordmerke, splash, tegner } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');
const N = 'drive';

const filer = {
  'skjold-drive-ikon.svg': ikon(N, { str: 1024 }),
  'skjold-drive-ikon-flat.svg': flat(N, '#f2f2ee', 120),
  'skjold-drive-ikon-flat-mork.svg': flat(N, '#0b0b0c', 120),
  'skjold-drive-ordmerke-mork-bakgrunn.svg': ordmerke(N, false),
  'skjold-drive-ordmerke-lys-bakgrunn.svg': ordmerke(N, true),
};
for (const [n, s] of Object.entries(filer)) writeFileSync(join(D, n), s + '\n');
// Web: favicon (også merket i appen) og «Legg til på Hjem-skjerm»
writeFileSync(join(R, 'drive/web/public/favicon.svg'), ikon(N) + '\n');
console.log(Object.keys(filer).join('\n') + '\ndrive/web/public/favicon.svg');

const t = await tegner();
const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
for (const s of [96, 128, 512, 1024]) await png(ikon(N), s, `drive/merke/skjold-drive-${s}.png`);
// Uten runde hjørner (iOS og Android legger på sine egne)
await png(ikon(N, { rund: false }), 1024, 'drive/merke/skjold-drive-app-ikon.png');
await png(ikon(N, { rund: false }), 180, 'drive/web/public/apple-touch-icon.png');
await png(ikon(N), 512, 'install/unraid/skjold-drive.png');
// Appen (Expo): app-ikon, adaptivt Android-ikon (forgrunn og bakgrunn), splash, favicon og merket i appen.
// Forgrunnen er 108 dp; flisen svarer til de midterste 72 dp, så motivet holder seg i den trygge sonen (66 dp).
await png(ikon(N, { rund: false }), 1024, 'drive/app/assets/icon.png', { fyll: '#0e0b0a' });
await png(ikon(N, { bakgrunn: false, skala: 72 / 108 }), 1024, 'drive/app/assets/adaptive-icon.png');
await png(ikon(N, { motiv: false, rund: false }), 1024, 'drive/app/assets/adaptive-bakgrunn.png');
await png(splash(N, 1024, 1024, 0.86), 1024, 'drive/app/assets/splash-icon.png');
await png(ikon(N), 96, 'drive/app/assets/favicon.png');
await png(ikon(N), 256, 'drive/app/assets/merke.png');
// Velgeren av Skjold-programmer i Drive (drive/web/public/logo/) viser de andre logoene
await png(ikon('skriv'), 128, 'drive/web/public/logo/skriv.png');
await png(ikon('notat'), 128, 'drive/web/public/logo/notat.png');
await t.lukk();
