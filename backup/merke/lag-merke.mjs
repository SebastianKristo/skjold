// Skjold Backup-merket (valgt av eieren 12.12.2026): en sirkelpil i teal rundt en boks i gull, på en mørk flis.
// Tegningen ligger i docs/produkter/logo/flis.mjs («backup»), i samme stil som Drive, Kontor og Bilder.
//   node backup/merke/lag-merke.mjs      (trenger Playwright med Chromium)
// Lager merket, favicon og PWA-ikonene i programmet, ikonet i Skjold Stack, Unraid-ikonet og logoen i appvelgerne.
// Etterpå: node scripts/appvelger/lag-appvelger.mjs og node docs/produkter/logo/lag-ikoner.mjs.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flis, flat } from '../../docs/produkter/logo/flis.mjs';
import { tegner } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '../..');
const PUBLIC = join(D, '../public'), STACK = join(R, 'stack/public/icons');

// Ikonet i programmet (favicon) og i Skjold Stack. hytte-backup.svg i Stack beholdes for dashbord som er lagret med den.
const medTittel = flis('backup', { str: 1024 }).replace('>', '>\n<title>Skjold Backup</title>');
const svgFiler = {
  [join(D, 'skjold-backup-ikon.svg')]: flis('backup', { str: 1024 }),
  [join(D, 'skjold-backup-ikon-flat.svg')]: flat('backup'),
  [join(PUBLIC, 'icon.svg')]: medTittel,
  [join(STACK, 'skjold-backup.svg')]: medTittel,
  [join(STACK, 'hytte-backup.svg')]: medTittel,
};
for (const [f, s] of Object.entries(svgFiler)) { writeFileSync(f, s + '\n'); console.log('✓ ' + f); }

const t = await tegner();
const ikon = flis('backup');
// Maskerbar (Android skjærer til selv): flisen helt ut, motivet krympet inn i den trygge sirkelen.
const maskerbar = flis('backup', { rund: false, skala: 0.78 });
const png = [
  [ikon, 1024, join(D, 'skjold-backup-1024.png')],
  [ikon, 192, join(D, 'skjold-backup-192.png')],
  [ikon, 180, join(PUBLIC, 'icon-180.png')],
  [ikon, 192, join(PUBLIC, 'pwa/ikon-192.png')],
  [ikon, 512, join(PUBLIC, 'pwa/ikon-512.png')],
  [maskerbar, 512, join(PUBLIC, 'pwa/ikon-maskable-512.png')],
  [ikon, 512, join(R, 'install/unraid/skjold-backup.png')],
  // Appvelgerne (72 px), Bifrost på Android og Drive sin programvelger (128 px)
  ...['scripts/appvelger/logo', 'bilder/app/assets/apper', 'musikk/app/assets/apper', 'nettleser/utvidelse/felles/apper']
    .map((f) => [ikon, 72, join(R, f, 'backup.png')]),
  [ikon, 128, join(R, 'nettleser/android/app/src/main/res/drawable-nodpi/tjeneste_backup.png')],
  [ikon, 128, join(R, 'drive/web/public/logo/backup.png')],
];
for (const [svg, px, ut] of png) { await t.png(svg, px, ut); console.log('✓ ' + ut); }
await t.lukk();
