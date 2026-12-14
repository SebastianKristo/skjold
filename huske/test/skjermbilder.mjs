// Skjermbilder av Skjold Huske (Playwright med Chromium). Ikke en del av npm test.
//   MOCK_DATA=1 DATA_DIR=/tmp/huske-demo node server.js
//   node test/skjermbilder.mjs http://localhost:8383 ./bilder
// Tar bilde av oppsettet på en ny server, lager administratoren «demo», og tar bilder av web-appen på telefon og PC.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const krev = createRequire(process.env.PLAYWRIGHT_DIR || import.meta.url);
let pw;
try { pw = krev('playwright'); } catch { pw = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const BASE = process.argv[2] || 'http://localhost:8383';
const UT = process.argv[3] || 'bilder';
mkdirSync(UT, { recursive: true });

const nettleser = await pw.chromium.launch();
const ENHETER = { telefon: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, pc: { viewport: { width: 1440, height: 900 } } };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  for (const [navn, enhet] of Object.entries(ENHETER)) {
    const ctx = await nettleser.newContext({ ...enhet, deviceScaleFactor: 2, colorScheme: 'dark', locale: 'nb-NO', timezoneId: 'Europe/Oslo' });
    const side = await ctx.newPage();
    await side.goto(BASE + '/login');
    await side.waitForSelector('h1');
    await vent(400);
    await side.screenshot({ path: join(UT, `${navn}-1-oppsett.png`) });
    const passord = side.getByRole('button', { name: 'Lag konto med passord' });
    if (await passord.count()) {
      await passord.click();
      await side.screenshot({ path: join(UT, `${navn}-2-oppsett-passord.png`) });
      await side.fill('input[aria-label=Brukernavn]', 'demo');
      await side.fill('input[aria-label="Ditt navn"]', 'Kari Nordmann');
      await side.fill('input[aria-label=Passord]', 'demo-passord');
      await side.click('button[type=submit]');
    } else {
      await side.fill('input[aria-label=Brukernavn]', 'demo');
      await side.fill('input[aria-label=Passord]', 'demo-passord');
      await side.click('button[type=submit]');
    }
    await side.waitForURL('**/huske/**');
    await side.waitForSelector('#hk-prof');
    await vent(800);
    await side.screenshot({ path: join(UT, `${navn}-3-huske.png`) });
    if (navn === 'telefon') { await side.goto(BASE + '/huske/#/alt'); await vent(600); await side.screenshot({ path: join(UT, `${navn}-4-alle.png`) }); }
    await side.click('#hk-prof');
    await vent(300);
    await side.screenshot({ path: join(UT, `${navn}-5-profilmeny.png`) });
    await side.getByRole('menuitem', { name: 'Innstillinger for Huske' }).click();
    await side.waitForSelector('[data-hent-lab]');
    await vent(600);
    await side.screenshot({ path: join(UT, `${navn}-6-innstillinger.png`) });
    await side.$eval('[data-hent-lab]', (el) => el.scrollIntoView({ block: 'center' }));
    await vent(300);
    await side.screenshot({ path: join(UT, `${navn}-7-flytting.png`) });
    await side.$eval('[data-cloud]', (el) => el.scrollIntoView({ block: 'center' }));
    await vent(300);
    await side.screenshot({ path: join(UT, `${navn}-8-server.png`) });
    // Utlogget: innloggingssiden.
    const ny = await nettleser.newContext({ ...enhet, deviceScaleFactor: 2, colorScheme: 'dark', locale: 'nb-NO' });
    const inn = await ny.newPage();
    await inn.goto(BASE + '/login');
    await inn.waitForSelector('h1');
    await vent(300);
    await inn.screenshot({ path: join(UT, `${navn}-9-innlogging.png`) });
    await ny.close();
    await ctx.close();
  }
} finally { await nettleser.close(); }
console.log('Bildene ligger i', UT);
