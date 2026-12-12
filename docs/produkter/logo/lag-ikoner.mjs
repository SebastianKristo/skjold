// Lager ikonene i tjenestetabellen (README.md på toppen og docs/produkter/README.md): docs/produkter/img/<id>-ikon.png.
// Alle blir like: 96 × 96 punkter i 2x (192 × 192 piksler), avrundet firkant (hjørner 22,5 %, som appikonene) og en
// tynn grå kant, så de synes både i mørkt og lyst tema på GitHub.
//
// Hvert ikon hentes fra logoen appen eller produktsiden bruker i dag. Lyd og Cloud har egne fliser (flis.mjs); de
// skrives til skjold-lyd-ikon.svg og skjold-cloud-ikon.svg her. Endrer du en logo, kjør dette på nytt.
//   node docs/produkter/logo/lag-ikoner.mjs   (trenger Playwright med Chromium)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner } from './logoer.mjs';
import { flis } from './flis.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..', '..');
for (const n of ['lyd', 'cloud']) writeFileSync(join(D, `skjold-${n}-ikon.svg`), flis(n, { str: 1024 }) + '\n');

// id → logoen (sti fra roten av repoet)
export const KILDER = {
  lyd: 'docs/produkter/logo/skjold-lyd-ikon.svg',
  musikk: 'musikk/app/assets/icon.png',
  media: 'docs/produkter/logo/skjold-media-ikon.svg',
  bilder: 'bilder/merke/skjold-bilder-ikon.svg',
  drive: 'drive/merke/skjold-drive-ikon.svg',
  kontor: 'kontor/merke/skjold-kontor-ikon.svg',
  skriv: 'docs/produkter/logo/skjold-skriv-ikon.svg',
  notat: 'docs/produkter/logo/skjold-notat-ikon.svg',
  glimt: 'glimt/merke/skjold-glimt-ikon.svg',
  stack: 'install/unraid/skjold-stack.png',
  cloud: 'docs/produkter/logo/skjold-cloud-ikon.svg',
  backup: 'backup/merke/skjold-backup-ikon.svg',
  bifrost: 'nettleser/merke/ikon.svg',
  torget: 'butikk/merke/skjold-torget-ikon.svg',
  lab: 'lab/public/icons/app-icon-1024.png',
};

const dataUrl = (f) => `data:image/${f.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${readFileSync(join(R, f)).toString('base64')}`;
const ramme = (f) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><clipPath id="r"><rect width="96" height="96" rx="21.6"/></clipPath></defs>` +
  `<image href="${dataUrl(f)}" width="96" height="96" clip-path="url(#r)"/>` +
  `<rect x=".5" y=".5" width="95" height="95" rx="21.1" fill="none" stroke="#8b8b86" stroke-opacity=".35"/></svg>`;

const t = await tegner();
for (const [id, f] of Object.entries(KILDER)) {
  await t.png(ramme(f), 192, join(D, '..', 'img', `${id}-ikon.png`));
  console.log(`docs/produkter/img/${id}-ikon.png  ←  ${f}`);
}
await t.lukk();
