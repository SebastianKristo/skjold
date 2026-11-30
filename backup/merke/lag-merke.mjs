// Skjold Backup-merket: en mørk, avrundet flis med et skjold, og inni skjoldet en klokke med en pil rundt
// (tilbake i tid: versjoner og gjenoppretting). Samme familie som Skjold Drive, Skriv og Notat: mørk flis,
// farge i hjørnet, lyse linjer og én aksentfarge. Aksenten er blågrønn (#2fa39a), som ingen andre bruker.
//   node backup/merke/lag-merke.mjs      (trenger Playwright med Chromium for PNG-ene)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const UNRAID = join(D, '../../install/unraid'), PUBLIC = join(D, '../public'), STACK = join(D, '../../stack/public/icons');
const AKSENT = '#2fa39a', LYS = '#f2f2ee';

// Motivet er tegnet i et 200-rutenett og skaleres til 1024.
const SKJOLD = 'M100 44 L150 61 v39 c0 29 -21 46 -50 57 c-29 -11 -50 -28 -50 -57 v-39 z';
// Pil rundt klokka: en bue på 320 grader mot klokka (tilbake i tid). Åpningen er til venstre, og pilspissen peker ned i den.
const BUE = 'M76.5 108.6 A25 25 0 1 0 76.5 91.4';
const SPISS = 'M85.6 87.2 L76.5 91.4 L72.3 82.3';
const motiv = (strek, aksent, fyll = strek, fyllOp = 0.06) =>
  `<path d="${SKJOLD}" fill="${fyll}" fill-opacity="${fyllOp}" stroke="${strek}" stroke-opacity=".92" stroke-width="5" stroke-linejoin="round"/>` +
  `<path d="${BUE}" fill="none" stroke="${strek}" stroke-width="6" stroke-linecap="round"/>` +
  `<path d="${SPISS}" fill="none" stroke="${aksent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="M100 86 v14 l9 7" fill="none" stroke="${aksent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;

const flis = (rx = 230) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${AKSENT}" stop-opacity=".38"/><stop offset=".55" stop-color="#18181a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient></defs>
<rect width="1024" height="1024" rx="${rx}" fill="#0b0b0c"/>
<rect width="1024" height="1024" rx="${rx}" fill="url(#g)"/>
${rx ? `<rect x="5" y="5" width="1014" height="1014" rx="${rx - 5}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="10"/>` : ''}
<g transform="scale(5.12)">${motiv(LYS, AKSENT)}</g>
</svg>`;

/** Flat utgave: bare motivet i én farge på gjennomsiktig bakgrunn. */
const flat = (farge = LYS) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 36 120 128" width="120" height="128">
${motiv(farge, farge, farge, 0.12)}</svg>`;

// Ikonet i programmet (favicon) og i Skjold Stack. hytte-backup.svg i Stack beholdes for dashbord som er lagret med den.
const medTittel = flis().replace('>', '>\n<title>Skjold Backup</title>');
const svgFiler = {
  [join(D, 'skjold-backup-ikon.svg')]: flis(),
  [join(D, 'skjold-backup-ikon-flat.svg')]: flat(),
  [join(PUBLIC, 'icon.svg')]: medTittel,
  [join(STACK, 'skjold-backup.svg')]: medTittel,
  [join(STACK, 'hytte-backup.svg')]: medTittel,
};
for (const [f, s] of Object.entries(svgFiler)) { writeFileSync(f, s + '\n'); console.log('✓ ' + f); }

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
for (const [ut, px] of [[join(D, 'skjold-backup-1024.png'), 1024], [join(D, 'skjold-backup-192.png'), 192], [join(PUBLIC, 'icon-180.png'), 180], [join(UNRAID, 'skjold-backup.png'), 512]]) {
  await p.setViewportSize({ width: px, height: px });
  await p.setContent(`<html><body style="margin:0;background:transparent">${flis().replace('width="1024" height="1024"', `width="${px}" height="${px}"`)}</body></html>`);
  await p.locator('svg').screenshot({ path: ut, omitBackground: true });
  console.log('✓ ' + ut);
}
await b.close();
