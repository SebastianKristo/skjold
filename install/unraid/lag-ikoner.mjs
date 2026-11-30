// Lager ikonene til hjelpe-containerne (database, maskinlæring, API og backup), så hver container i Unraid har sitt
// eget ikon. Hvert ikon har rollens symbol i tjenestens farge, og tjenestens logo i hjørnet.
//   node install/unraid/lag-ikoner.mjs                         (trenger Playwright med Chromium)
//   node install/unraid/lag-ikoner.mjs skjold-oppdaterer.png   (bare de som er nevnt)
// skjold-kontor.png er Skjold Kontor (hovedikonet, samme motiv som kontor/merke/).
// skjold-oppdaterer.png er Skjold Oppdaterer (felles for alle tjenestene, derfor uten logo i hjørnet).
// skjold-nattkopi*.png er hjelpetjenesten Skjold Nattkopi. Logoen til Skjold Backup (skjold-backup.png) lages av
// backup/merke/lag-merke.mjs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HER = dirname(fileURLToPath(import.meta.url));
const W = '#f2f2ee';

const SYMBOL = {
  db: `<ellipse cx="100" cy="66" rx="40" ry="14" fill="none" stroke="${W}" stroke-width="9"/><path d="M60 66v68c0 8 18 14 40 14s40-6 40-14V66M60 100c0 8 18 14 40 14s40-6 40-14" fill="none" stroke="${W}" stroke-width="9"/>`,
  ml: (a) => `<path d="M92 48l10 30 30 10-30 10-10 30-10-30-30-10 30-10z" fill="${W}"/><path d="M138 112l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" fill="${a}"/><path d="M58 122l4 11 11 4-11 4-4 11-4-11-11-4 11-4z" fill="${W}" opacity=".7"/>`,
  api: (a) => `<path d="M80 54c-14 0-18 8-18 18v12c0 8-4 14-12 16 8 2 12 8 12 16v12c0 10 4 18 18 18M120 54c14 0 18 8 18 18v12c0 8 4 14 12 16-8 2-12 8-12 16v12c0 10-4 18-18 18" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="100" cy="100" r="9" fill="${a}"/>`,
  backup: (a) => `<path d="M138 100a38 38 0 1 1-12-28" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round"/><path d="M100 78v24l14 10" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M130 50v26h-26" fill="none" stroke="${a}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
  // Skjold Kontor: et ark med tekstlinjer og et lite regneark-rutenett i aksentfargen (sentrert, derfor flyttet 8,8).
  kontor: (a) => `<g transform="translate(8 8)"><rect x="56" y="42" width="88" height="116" rx="14" fill="${W}" fill-opacity="0.07" stroke="${W}" stroke-opacity=".92" stroke-width="7"/><path d="M74 68h52M74 84h34" stroke="${W}" stroke-width="7" stroke-linecap="round"/><rect x="74" y="102" width="52" height="36" rx="5" fill="none" stroke="${a}" stroke-width="6"/><path d="M100 102v36M74 120h52" stroke="${a}" stroke-width="5"/></g>`,
  oppdater: (a) => `<path d="M60 92a40 40 0 0 1 72-20" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round"/><path d="M136 50v26h-26" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M140 112a40 40 0 0 1-72 20" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round"/><path d="M64 154v-26h26" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M100 80v38M86 106l14 14 14-14" fill="none" stroke="${a}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
};

// [fil, symbol, farge, logo i hjørnet (fil i denne mappa, eller null)]
const IKONER = [
  ['skjold-bilder-db.png', 'db', '#b04a9a', 'skjold-bilder.png'],
  ['skjold-bilder-ml.png', 'ml', '#b04a9a', 'skjold-bilder.png'],
  ['skjold-notat-db.png', 'db', '#5fb3a1', 'skjold-notat.png'],
  ['skjold-notat-api.png', 'api', '#5fb3a1', 'skjold-notat.png'],
  ['skjold-notat-backup.png', 'backup', '#5fb3a1', 'skjold-notat.png'],
  ['skjold-nattkopi.png', 'backup', '#f0c46a', null],
  ['skjold-nattkopi-dokumenter.png', 'backup', '#7a8cff', 'skjold-skriv.png'],
  ['skjold-nattkopi-bilder.png', 'backup', '#b04a9a', 'skjold-bilder.png'],
  ['skjold-nattkopi-drive.png', 'backup', '#e0705a', 'skjold-drive.png'],
  ['skjold-oppdaterer.png', 'oppdater', '#d9a441', null],
  ['skjold-kontor.png', 'kontor', '#f0c46a', null],
];
const BARE = process.argv.slice(2);

const svg = (sym, a, logo) => {
  const s = typeof SYMBOL[sym] === 'function' ? SYMBOL[sym](a) : SYMBOL[sym];
  const merke = logo ? `<rect x="128" y="128" width="62" height="62" rx="16" fill="#0b0b0c"/><image href="data:image/png;base64,${readFileSync(join(HER, logo)).toString('base64')}" x="132" y="132" width="54" height="54"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="512" height="512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}" stop-opacity=".42"/><stop offset=".55" stop-color="#18181a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient><clipPath id="c"><rect width="200" height="200" rx="45"/></clipPath></defs><g clip-path="url(#c)"><rect width="200" height="200" fill="#0b0b0c"/><rect width="200" height="200" fill="url(#g)"/><rect x="1" y="1" width="198" height="198" rx="44" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/><g transform="translate(-8 -8)">${s}</g>${merke}</g></svg>`;
};

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
for (const [fil, sym, a, logo] of IKONER) {
  if (BARE.length && !BARE.includes(fil)) continue;
  await p.setContent(`<html><body style="margin:0;background:transparent">${svg(sym, a, logo)}</body></html>`);
  await p.locator('svg').screenshot({ path: join(HER, fil), omitBackground: true });
  console.log('✓ ' + fil);
}
await b.close();
