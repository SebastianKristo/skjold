// Skjermbilder av Skjold Torden med fiktive data (Playwright med Chromium).
//   TORDEN_DATA=falsk PORT=8282 DATA_DIR=/tmp/torden-demo node server.js
//   node test/skjermbilder.mjs http://localhost:8282 ./bilder
// Lager administratoren «demo» hvis serveren er ny, legger til noen steder og tar bilder av alle visningene
// på telefon og PC, i mørkt og lyst tema.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const krev = createRequire(process.env.PLAYWRIGHT_DIR || import.meta.url);
let pw;
try { pw = krev('playwright'); } catch { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }

const BASE = process.argv[2] || 'http://localhost:8282';
const UT = process.argv[3] || 'bilder';
mkdirSync(UT, { recursive: true });

const STEDER = [
  { navn: 'Oslo', lat: 59.9133, lon: 10.7389 },
  { navn: 'Bergen', lat: 60.3913, lon: 5.3221 },
  { navn: 'Tromsø', lat: 69.6492, lon: 18.9553 },
  { navn: 'Lillehammer', lat: 61.1153, lon: 10.4662 },
];

async function klargjør(ctx) {
  const r = ctx.request;
  const o = await (await r.get(BASE + '/api/oppstart')).json();
  if (o.oppsett) await r.post(BASE + '/api/oppsett', { data: { navn: 'Kari Demo', brukernavn: 'demo', passord: 'demo-passord' }, headers: { origin: BASE } });
  else await r.post(BASE + '/api/logg-inn', { data: { brukernavn: 'demo', passord: 'demo-passord' }, headers: { origin: BASE } });
  const mine = (await (await r.get(BASE + '/api/steder/mine')).json()).steder;
  for (const s of STEDER) {
    const info = (await (await r.get(`${BASE}/api/steder/punkt?lat=${s.lat}&lon=${s.lon}`)).json()).sted;
    if (!mine.some((m) => m.id === info.id)) await r.post(BASE + '/api/steder/mine', { data: { ...info, navn: s.navn }, headers: { origin: BASE } });
    await r.post(BASE + '/api/steder/nylige', { data: { ...info, navn: s.navn }, headers: { origin: BASE } });
  }
  const oslo = (await (await r.get(BASE + '/api/steder/mine')).json()).steder[0];
  await r.patch(BASE + '/api/meg', { data: { valg: { sisteSted: oslo } }, headers: { origin: BASE } });
}

const ENHETER = { telefon: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, pc: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };

const nettleser = await pw.chromium.launch();
for (const [enhet, valg] of Object.entries(ENHETER)) {
  for (const tema of ['mork', 'lys']) {
    const ctx = await nettleser.newContext({ ...valg, locale: 'nb-NO', timezoneId: 'Europe/Oslo', colorScheme: tema === 'lys' ? 'light' : 'dark' });
    await klargjør(ctx);
    await ctx.request.patch(BASE + '/api/meg', { data: { valg: { tema, varselvisning: 'tabell' } }, headers: { origin: BASE } });
    const side = await ctx.newPage();
    side.on('pageerror', (e) => console.error('Feil på siden:', e.message));
    const ta = async (navn, fullside = enhet === 'telefon') => {
      await side.waitForTimeout(500);
      await side.screenshot({ path: join(UT, `${navn}-${enhet}-${tema}.png`), fullPage: fullside });
      console.log(`${navn}-${enhet}-${tema}.png`);
    };
    const vent = () => side.waitForSelector('.innhold > :not(.laster)', { timeout: 15000 });
    await side.goto(BASE + '/'); await side.waitForSelector('.vs-timer'); await ta('na');
    if (enhet === 'pc') {
      for (const [navn, width, height] of [['pc', 1440, 900], ['nettbrett', 820, 1180]]) {
        await side.setViewportSize({ width, height });
        await side.locator('.vs-dager').evaluate(el => el.scrollIntoView());
        await side.waitForSelector('.vs-kompakt');
        assert.equal(await side.locator('.vs-panel').isVisible(), true);
        assert.equal(await side.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await ta('uke-' + navn);
        await side.click('.vs-kartkort [data-k="vind"]');
        await side.click('.vs-utvid');
        await side.waitForSelector('.vs-kart [data-k="vind"][aria-pressed="true"]');
        await side.keyboard.press('Escape');
        await side.click('.vs-sted:has-text("Bergen")');
        await side.waitForSelector('.vs-by:has-text("Bergen")');
        await side.click('.vs-sted:has-text("Oslo")');
        await side.waitForSelector('.vs-by:has-text("Oslo")');
      }
      await side.setViewportSize(valg.viewport);
    }
    await side.goto(BASE + '/varsel'); await vent(); await ta('varsel-tabell');
    await side.click('.detaljer-knapp'); await ta('varsel-timer');
    await side.click('.segment button:nth-child(2)'); await side.waitForSelector('.graf-rull svg'); await ta('varsel-graf');
    await side.click('.segment button:nth-child(1)');
    await side.goto(BASE + '/langtid'); await vent(); await side.click('.segment button:nth-child(2)'); await vent(); await ta('21-dager');
    await side.goto(BASE + '/sammenlign'); await vent(); await ta('sammenligning');
    await side.goto(BASE + '/forhold'); await vent(); await ta('andre-forhold');
    await side.goto(BASE + '/kart'); await side.waitForTimeout(2500); await ta('kart', false);
    await side.goto(BASE + '/'); await vent();
    await side.click('[aria-label="Søk etter sted"]'); await side.waitForSelector('.tre-dager div', { timeout: 15000 }); await ta('mine-steder', false);
    await side.fill('.søkefelt input', 'Lille'); await side.waitForSelector('.sted-rad-liste .velg'); await side.waitForTimeout(400); await ta('sok', false);
    await side.keyboard.press('Escape');
    await side.click('#sted-knapp'); await side.waitForTimeout(600); await ta('stedsark', false);
    await ctx.close();
  }
}
await nettleser.close();
