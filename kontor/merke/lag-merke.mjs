// Skjold Kontor-merkene, i samme stil som Skjold Bilder (mørk flis med gjennomsiktige, fargede kort):
//   Kontor        tre kort i vifte (indigo, grønn og korall)
//   Dokument      magenta og indigo kort, med tekstlinjer
//   Regneark      gull og grønt kort, med rutenett
//   Presentasjon  magenta og korall lysbilde, med spilleknapp og fot i gull
// Tegningene ligger i docs/produkter/logo/flis.mjs (felles med Skjold Drive).
//   node kontor/merke/lag-merke.mjs       (trenger Playwright med Chromium, lokalt eller globalt)
// Lager logoene her (skjold-<app>-ikon.svg, flate utgaver og ordmerker, og skjold-<app>-1024.png), logoen i
// redigeringsmotoren (kontor/tema/bilder/ikon.svg), logoene i Drive, Unraid-ikonet, logoen i appvelgerne og ikonene til
// appene (kontor/app/assets og assets/<app>). Etterpå: node scripts/appvelger/lag-appvelger.mjs og
// kontor/desktop/scripts/ikoner.sh (programikonene til skrivebordet).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner } from '../../docs/produkter/logo/logoer.mjs';
import { flis, flat, ordmerke, splash } from '../../docs/produkter/logo/flis.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');
const BG = '#0b0b0c';
const APPER = ['kontor', 'dokument', 'regneark', 'presentasjon'];

const filer = {
  'kontor/tema/bilder/ikon.svg': flis('kontor', { str: 1024 }),
  'drive/web/public/kontor.svg': flis('kontor', { str: 1024 }),
  'drive/web/public/logo/kontor.svg': flis('kontor', { str: 1024 }),
};
for (const a of APPER) {
  filer[`kontor/merke/skjold-${a}-ikon.svg`] = flis(a, { str: 1024 });
  filer[`kontor/merke/skjold-${a}-ikon-flat.svg`] = flat(a, '#f2f2ee', 120);
  filer[`kontor/merke/skjold-${a}-ikon-flat-mork.svg`] = flat(a, BG, 120);
  filer[`kontor/merke/skjold-${a}-ordmerke-mork-bakgrunn.svg`] = ordmerke(a, false);
  filer[`kontor/merke/skjold-${a}-ordmerke-lys-bakgrunn.svg`] = ordmerke(a, true);
}
for (const [n, s] of Object.entries(filer)) writeFileSync(join(R, n), s + '\n');
console.log(Object.keys(filer).join('\n'));

const t = await tegner();
const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
await png(flis('kontor'), 512, 'install/unraid/skjold-kontor.png');
// Logoen i appvelgerne (72 px) og i Bifrost på Android (128 px)
for (const f of ['scripts/appvelger/logo', 'bilder/app/assets/apper', 'musikk/app/assets/apper', 'nettleser/utvidelse/felles/apper']) {
  await png(flis('kontor'), 72, `${f}/kontor.png`);
}
await png(flis('kontor'), 128, 'nettleser/android/app/src/main/res/drawable-nodpi/tjeneste_kontor.png');

for (const a of APPER) {
  // Kilden til programikonene på skrivebordet (kontor/desktop/scripts/ikoner.sh)
  await png(flis(a), 1024, `kontor/merke/skjold-${a}-1024.png`);
  // Appene (Expo): Skjold Kontor i assets/, de andre i assets/<app>/ (som i src/logikk/variant.ts).
  const ut = a === 'kontor' ? 'kontor/app/assets' : `kontor/app/assets/${a}`;
  // iOS: hele flisen uten runde hjørner og uten gjennomsiktighet (systemet runder selv)
  await png(flis(a, { rund: false }), 1024, `${ut}/icon.png`, { fyll: BG });
  // Android: forgrunnen er 108 dp; flisen svarer til de midterste 72 dp, så motivet holder seg i den trygge sonen (66 dp)
  await png(flis(a, { bakgrunn: false, skala: 72 / 108 }), 1024, `${ut}/adaptive-icon.png`);
  await png(flis(a, { motiv: false, rund: false }), 1024, `${ut}/adaptive-bakgrunn.png`, { fyll: BG });
  await png(splash(a, 1024, 1024, 0.86), 1024, `${ut}/splash-icon.png`);
  await png(flis(a), 96, `${ut}/favicon.png`);
  // Merket i appen (KontorMerke i src/ui.tsx)
  await png(flis(a), 256, `${ut}/merke.png`);
}
await t.lukk();
