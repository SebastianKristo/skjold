// Lager logoene til Skjold Skriv og Skjold Notat for produktsidene og Unraid.
// Tegningene ligger i logoer.mjs (felles for Drive, Kontor, Skriv og Notat). Drive og Kontor lages av
// drive/merke/lag-merke.mjs og kontor/merke/lag-merke.mjs. Kopiene i skriv/ og notat/ kommer fra de gamle repoene.
//   node docs/produkter/logo/lag-logoer.mjs   (trenger Playwright med Chromium)
// Etterpå: node install/unraid/lag-ikoner.mjs (hjelpe-containerne har logoen i hjørnet),
// node docs/produkter/lag-bannere.mjs (bannerne og ikonene på produktsidene) og node scripts/appvelger/lag-appvelger.mjs.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ikon, tegner } from './logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..', '..');
const t = await tegner();
for (const n of ['skriv', 'notat']) {
  writeFileSync(join(D, `skjold-${n}-ikon.svg`), ikon(n, { str: 1024 }) + '\n');
  await t.png(ikon(n), 512, join(R, `install/unraid/skjold-${n}.png`));
  console.log(`docs/produkter/logo/skjold-${n}-ikon.svg\ninstall/unraid/skjold-${n}.png`);
}
// Notat- og Skriv-logoen i appvelgerne (72 px), i Bifrost på Android (128 px) og i Drive sin programvelger (128 px).
// Logoene til Drive og Kontor lages av drive/merke/ og kontor/merke/. Etterpå: node scripts/appvelger/lag-appvelger.mjs.
for (const n of ['notat', 'skriv']) {
  for (const f of ['scripts/appvelger/logo', 'bilder/app/assets/apper', 'musikk/app/assets/apper', 'nettleser/utvidelse/felles/apper']) {
    await t.png(ikon(n), 72, join(R, `${f}/${n}.png`));
    console.log(`${f}/${n}.png`);
  }
  for (const f of [`nettleser/android/app/src/main/res/drawable-nodpi/tjeneste_${n}.png`, `drive/web/public/logo/${n}.png`]) {
    await t.png(ikon(n), 128, join(R, f));
    console.log(f);
  }
}
await t.lukk();
