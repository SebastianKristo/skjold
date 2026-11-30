// Lager logoene til Skjold Skriv og Skjold Notat for produktsidene og Unraid.
// Tegningene ligger i logoer.mjs (felles for Drive, Kontor, Skriv og Notat). Drive og Kontor lages av
// drive/merke/lag-merke.mjs og kontor/merke/lag-merke.mjs. Kopiene i skriv/ og notat/ kommer fra de gamle repoene.
//   node docs/produkter/logo/lag-logoer.mjs   (trenger Playwright med Chromium)
// Etterpå: node install/unraid/lag-ikoner.mjs (hjelpe-containerne har logoen i hjørnet) og
// node docs/produkter/lag-bannere.mjs (bannerne og ikonene på produktsidene).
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
await t.lukk();
