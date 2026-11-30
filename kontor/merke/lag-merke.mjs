// Skjold Kontor-merket: tre ark i vifte – presentasjon (oransje), regneark (grønt rutenett) og dokument (blå linjer).
// Tegningen ligger i docs/produkter/logo/logoer.mjs (felles for Drive, Kontor, Skriv og Notat).
//   node kontor/merke/lag-merke.mjs       (trenger Playwright med Chromium, lokalt eller globalt)
// Lager tjenestelogoen her, logoen i redigeringsmotoren (kontor/tema/bilder/ikon.svg), logoen i Drive, Unraid-ikonet
// og ikonene til Skjold Kontor-appen (kontor/app/assets). Programikonene til skrivebordet lages etterpå av
// kontor/desktop/scripts/ikoner.sh kontor.
// Dokument, Regneark og Presentasjon har egne ikoner (skjold-<app>-ikon.svg), som ikke lages her.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ikon, flat, ordmerke, splash, tegner } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');
const N = 'kontor';

const filer = {
  'kontor/merke/skjold-kontor-ikon.svg': ikon(N, { str: 1024 }),
  'kontor/merke/skjold-kontor-ikon-flat.svg': flat(N, '#f2f2ee', 120),
  'kontor/merke/skjold-kontor-ikon-flat-mork.svg': flat(N, '#0b0b0c', 120),
  'kontor/merke/skjold-kontor-ordmerke-mork-bakgrunn.svg': ordmerke(N, false),
  'kontor/merke/skjold-kontor-ordmerke-lys-bakgrunn.svg': ordmerke(N, true),
  'kontor/tema/bilder/ikon.svg': ikon(N, { str: 1024 }),
  'drive/web/public/kontor.svg': ikon(N, { str: 1024 }),
  'drive/web/public/logo/kontor.svg': ikon(N, { str: 1024 }),
};
for (const [n, s] of Object.entries(filer)) writeFileSync(join(R, n), s + '\n');
console.log(Object.keys(filer).join('\n'));

const t = await tegner();
const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
await png(ikon(N), 1024, 'kontor/merke/skjold-kontor-1024.png');
await png(ikon(N), 512, 'install/unraid/skjold-kontor.png');
// Skjold Kontor-appen (Expo). Forgrunnen i det adaptive Android-ikonet er 108 dp; flisen svarer til de midterste 72 dp.
await png(ikon(N, { rund: false }), 1024, 'kontor/app/assets/icon.png', { fyll: '#120f08' });
await png(ikon(N, { bakgrunn: false, skala: 72 / 108 }), 1024, 'kontor/app/assets/adaptive-icon.png');
await png(ikon(N, { motiv: false, rund: false }), 1024, 'kontor/app/assets/adaptive-bakgrunn.png');
await png(splash(N, 1024, 1024, 0.86), 1024, 'kontor/app/assets/splash-icon.png');
await png(ikon(N), 96, 'kontor/app/assets/favicon.png');
await png(ikon(N), 512, 'kontor/app/assets/merke.png');
await t.lukk();
