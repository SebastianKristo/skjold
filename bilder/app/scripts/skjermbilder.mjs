#!/usr/bin/env node
// Tar skjermbilder av web-appen mot den falske serveren, på mobilbredde, iPad og desktop.
//   npm run build:web
//   node scripts/falsk-server.mjs &                    (port 2290)
//   FALSK_TOM=1 PORT=2291 node scripts/falsk-server.mjs &   (førstegangsoppsett)
//   node scripts/skjermbilder.mjs                       → skjermbilder/*.jpg
// Krever Playwright med Chromium (require('playwright')).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'skjermbilder');
mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE ?? 'http://localhost:2290';
const BASE_TOM = process.env.BASE_TOM ?? 'http://localhost:2291';

// Kartfliser: testmaskinen når ikke OpenStreetMap, så flisene byttes med en enkel, lys flis (appen gjør den mørk).
const tile = await sharp(Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e9e5dc"/>' +
  '<path d="M0 64H256M0 128H256M0 192H256M64 0V256M128 0V256M192 0V256" stroke="#d6d0c4" stroke-width="1"/>' +
  '<path d="M0 170C60 150 90 200 150 180S230 120 256 140" stroke="#ffffff" stroke-width="6" fill="none"/>' +
  '<path d="M40 0C60 70 30 120 90 256" stroke="#f5f2ea" stroke-width="3" fill="none"/></svg>',
)).png().toBuffer();

const VIEWS = {
  mobil: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  ipad: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1.5, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

async function api(path, token) {
  const r = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return r.json();
}

const login = await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@eksempel.no', password: 'skjold123' }) })).json();
const token = login.token;
// Et bilde med ansikter, sted og ting til visningen.
let showcase = null;
for (const b of (await api('/api/timeline/buckets', token)).slice(0, 14)) {
  for (const a of await api(`/api/timeline/bucket?bucket=${b.bucket}`, token)) {
    if (a.type !== 'image' || !a.lat || a.width < a.height) continue;
    const d = await api(`/api/assets/${a.id}`, token);
    if (d.faces.length >= 2 && d.faces.every((f) => f.person?.name) && d.objects.length && d.albums.length) { showcase = a.id; break; }
  }
  if (showcase) break;
}
console.log('Visning:', showcase);

const browser = await chromium.launch();
const shot = async (page, name) => {
  await page.waitForTimeout(900);
  const file = join(OUT, `${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
  console.log(file);
};

for (const [view, opts] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext({ ...opts, locale: 'nb-NO', colorScheme: 'dark' });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: tile }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${view}] sidefeil:`, e.message));

  // Innlogging (og førstegangsoppsett på en tom server).
  await page.goto(`${BASE}/login`);
  await page.getByText('Logg inn med Skjold').waitFor();
  await shot(page, `${view}-innlogging`);
  if (view !== 'ipad') {
    const p2 = await ctx.newPage();
    try {
      await p2.goto(`${BASE_TOM}/login`);
      await p2.getByText('Lag administratoren').waitFor({ timeout: 8000 });
      await shot(p2, `${view}-forstegangsoppsett`);
    } catch { console.log('Hopper over førstegangsoppsett (start den tomme serveren på 2291).'); }
    await p2.close();
  }

  await page.getByPlaceholder('deg@eksempel.no').fill('admin@eksempel.no');
  await page.getByPlaceholder('Passord', { exact: true }).fill('skjold123');
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click();
  await page.getByText('Ett år siden').first().waitFor();
  await page.waitForTimeout(1200);
  await shot(page, `${view}-tidslinje`);

  // Visning med infopanel
  await page.goto(`${BASE}/bilde/${showcase}`);
  await page.waitForTimeout(800);
  if (view === 'mobil') await page.getByLabel('Info', { exact: true }).click();
  await page.getByText('Personer', { exact: true }).waitFor();
  await page.waitForTimeout(1500);
  await shot(page, `${view}-visning-info`);

  await page.goto(`${BASE}/utforsk`);
  await page.getByText('Steder', { exact: true }).waitFor();
  await page.waitForTimeout(1200);
  await shot(page, `${view}-sok-start`);

  await page.goto(`${BASE}/kart`);
  await page.locator('.skjold-klynge').first().waitFor();
  await page.waitForTimeout(1200);
  await shot(page, `${view}-kart`);
  await page.locator('.skjold-klynge').first().click();
  await page.waitForTimeout(1500);
  await shot(page, `${view}-kart-klynge`);

  await page.goto(`${BASE}/album`);
  await page.getByText('Sommer i Lofoten').last().waitFor();
  await page.waitForTimeout(1000);
  await shot(page, `${view}-album`);
  await page.getByText('Sommer i Lofoten').last().click();
  await page.waitForTimeout(1500);
  await shot(page, `${view}-album-lofoten`);

  await page.goto(`${BASE}/personer`);
  await page.getByText('Nora').first().waitFor();
  await page.waitForTimeout(1000);
  await shot(page, `${view}-personer`);

  if (view !== 'mobil') {
    await page.goto(`${BASE}/utforsk?q=hund%20p%C3%A5%20stranden`);
    await page.waitForTimeout(2000);
    await shot(page, `${view}-sok`);
    await page.goto(`${BASE}/admin/immich`);
    await page.waitForTimeout(1200);
    await shot(page, `${view}-admin-immich`);
    await page.goto(`${BASE}/admin/jobber`);
    await page.waitForTimeout(1200);
    await shot(page, `${view}-admin-jobber`);
  } else {
    await page.goto(`${BASE}/bibliotek`);
    await page.waitForTimeout(1000);
    await shot(page, `${view}-bibliotek`);
  }
  await ctx.close();
}
await browser.close();
