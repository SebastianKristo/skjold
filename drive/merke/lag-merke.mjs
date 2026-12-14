// Skjold Drive-merket: tre stablede kort på skrå trapp (indigo bakerst, grønn i midten, gull forrest) på en mørk flis,
// i samme stil som Skjold Bilder. Tegningen ligger i docs/produkter/logo/flis.mjs (felles med Skjold Kontor).
//   node drive/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
// Lager merket her, web-ikonene (drive/web/public), app-ikonene (drive/app/assets), Unraid-ikonet og logoen i
// appvelgerne (scripts/appvelger/logo, Bilder, Musikk, Bifrost). Etterpå: node scripts/appvelger/lag-appvelger.mjs.
// App-ikonene (hvit flis: drive/app/assets/icon.png, adaptive-icon.png og adaptive-bakgrunn.png, Finder-appen i drive/mac
// og programikonene til skrivebordet) lages av docs/produkter/logo/lag-hvite-ikoner.mjs.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ikon, tegner } from '../../docs/produkter/logo/logoer.mjs';
import { flis, flat, ordmerke, splash } from '../../docs/produkter/logo/flis.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');
const N = 'drive';
const BG = '#0b0b0c';

const filer = {
  'skjold-drive-ikon.svg': flis(N, { str: 1024 }),
  'skjold-drive-ikon-flat.svg': flat(N, '#f2f2ee', 120),
  'skjold-drive-ikon-flat-mork.svg': flat(N, BG, 120),
  'skjold-drive-ordmerke-mork-bakgrunn.svg': ordmerke(N, false),
  'skjold-drive-ordmerke-lys-bakgrunn.svg': ordmerke(N, true),
};
for (const [n, s] of Object.entries(filer)) writeFileSync(join(D, n), s + '\n');
// Web: favicon (også merket i appen) og «Legg til på Hjem-skjerm»
writeFileSync(join(R, 'drive/web/public/favicon.svg'), flis(N) + '\n');
console.log(Object.keys(filer).join('\n') + '\ndrive/web/public/favicon.svg');

const t = await tegner();
const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
for (const s of [96, 128, 512, 1024]) await png(flis(N), s, `drive/merke/skjold-drive-${s}.png`);
// Uten runde hjørner og uten gjennomsiktighet (iOS og Android legger på sine egne hjørner)
await png(flis(N, { rund: false }), 1024, 'drive/merke/skjold-drive-app-ikon.png', { fyll: BG });
await png(flis(N, { rund: false }), 180, 'drive/web/public/apple-touch-icon.png', { fyll: BG });
await png(flis(N), 512, 'install/unraid/skjold-drive.png');
// Appen (Expo): splash, favicon og merket i appen. App-ikonet lages av docs/produkter/logo/lag-hvite-ikoner.mjs.
await png(splash(N, 1024, 1024, 0.86), 1024, 'drive/app/assets/splash-icon.png');
await png(flis(N), 96, 'drive/app/assets/favicon.png');
await png(flis(N), 256, 'drive/app/assets/merke.png');
// Logoen i appvelgerne (72 px) og i Bifrost på Android (128 px)
for (const f of ['scripts/appvelger/logo', 'bilder/app/assets/apper', 'musikk/app/assets/apper', 'nettleser/utvidelse/felles/apper']) {
  await png(flis(N), 72, `${f}/drive.png`);
}
await png(flis(N), 128, 'nettleser/android/app/src/main/res/drawable-nodpi/tjeneste_drive.png');
// Velgeren av Skjold-programmer i Drive (drive/web/public/logo/) viser de andre logoene
await png(ikon('skriv'), 128, 'drive/web/public/logo/skriv.png');
await png(ikon('notat'), 128, 'drive/web/public/logo/notat.png');
await t.lukk();
