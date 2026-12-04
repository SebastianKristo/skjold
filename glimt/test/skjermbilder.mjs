// Skjermbilder av Skjold Glimt mot en falsk Ollama (glimt/skjermbilder/). Starter alt selv.
//   node glimt/test/skjermbilder.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const UT = join(D, '..', 'skjermbilder');
const require = createRequire(import.meta.url);
const { lagApp } = require('../src/app.js');
const falsk = require('./falsk-ollama.js');
let pw;
try { pw = require('playwright'); } catch { pw = createRequire(process.execPath.replace(/bin\/node(\.exe)?$/, 'lib/node_modules/'))('playwright'); }

mkdirSync(UT, { recursive: true });
const f = await falsk.start({ delayMs: 6 });
const data = mkdtempSync(join(tmpdir(), 'glimt-bilder-'));
const app = lagApp({ dataDir: data, env: { OLLAMA_URL: f.url, OLLAMA_MODELL: 'qwen3:8b' }, log: () => {} });
const server = app.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const b = await pw.chromium.launch();
const bilde = async (p, navn) => { await p.waitForTimeout(250); await p.screenshot({ path: join(UT, navn) }); console.log('glimt/skjermbilder/' + navn); };

try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'nb-NO', colorScheme: 'dark' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.error('Feil på siden:', e.message));
  await p.goto(BASE);
  await p.getByPlaceholder('Ditt navn').fill('Kari Nordmann');
  await p.getByPlaceholder('Brukernavn').fill('kari');
  await p.getByPlaceholder('Passord (minst 8 tegn)').fill('hemmelig-passord');
  await bilde(p, '0-oppsett.png');
  await p.getByRole('button', { name: 'Fortsett' }).click();
  await p.waitForSelector('.tom h1');

  // Noen eldre samtaler i sidepanelet, spredt over tid.
  const bruker = app.store.brukere.alle()[0];
  const D = 864e5, nå = Date.now();
  for (const [tittel, alder, festet] of [['Middag for seks på fredag', 0.1, false], ['Feilsøking av Docker-nettverk', 0.3, true], ['Oversett e-post til engelsk', 1.2, false],
    ['Plan for hyttetur i påsken', 3, false], ['Regex for norske postnumre', 5, false], ['Lyrion og multirom', 12, false], ['Sammendrag av årsrapport', 40, false]]) {
    const s = app.store.samtaler.lag(bruker.id, { tittel, modell: 'llama3.2:3b' });
    app.store.meldinger.lag(s.id, { rolle: 'bruker', innhold: tittel });
    app.store.db.prepare('UPDATE samtaler SET endret = ?, festet = ? WHERE id = ?').run(nå - alder * D, festet ? 1 : 0, s.id);
  }
  await p.reload();
  await p.waitForSelector('.tom h1');
  await p.waitForSelector('.rad');
  await bilde(p, '1-tom-side.png');

  // Samtale med kode, tabell, matte og tenking.
  await p.fill('#skrivefelt', 'Kan du vise meg kode for Fibonacci-tall i Python?');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.melding.assistent .kodeblokk');
  await p.waitForFunction(() => !document.querySelector('.melding.assistent.skriver') && document.querySelector('.katex'));
  await p.waitForFunction(() => document.title.includes('Fibonacci'));
  await p.locator('.melding.assistent .tenking summary').click();
  await bilde(p, '2-samtale-med-kode.png');
  await p.locator('.melding.assistent .tenking summary').click();

  // Modellvelgeren.
  await p.click('#modellvelger');
  await p.waitForSelector('.nedtrekk.modeller .merke');
  await p.waitForTimeout(300);
  await bilde(p, '3-modellvelger.png');
  await p.keyboard.press('Escape');

  // Innstillinger → Ollama (admin).
  await p.click('#meg');
  await p.getByRole('menuitem', { name: 'Ollama og brukere' }).click();
  await p.waitForSelector('.status-rad');
  await bilde(p, '5-innstillinger-ollama.png');
  await p.keyboard.press('Escape');

  // Mobil: samme konto i en smal nettleser.
  const kaker = await ctx.cookies();
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'nb-NO', colorScheme: 'dark' });
  await m.addCookies(kaker);
  const mp = await m.newPage();
  const sti = new URL(p.url()).pathname;
  await mp.goto(BASE + sti);
  await mp.waitForSelector('.melding.assistent .kodeblokk');
  await mp.waitForFunction(() => document.querySelector('.katex'));
  await mp.evaluate(() => { const s = document.querySelector('#samtale'); s.scrollTop = 0; });
  await bilde(mp, '4-mobil.png');
  await mp.click('.vis-panel');
  await mp.waitForTimeout(350);
  await bilde(mp, '4-mobil-sidepanel.png');
  await mp.goto(BASE + '/');
  await mp.waitForSelector('.tom h1');
  await bilde(mp, '4-mobil-tom-side.png');

  // Feil: Ollama svarer ikke.
  await f.lukk();
  app.ollama.tøm();
  await p.goto(BASE + '/');
  await p.waitForSelector('.tom .feilboks');
  await p.fill('#skrivefelt', 'Hei, er du der?');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.melding.assistent .feilboks');
  await bilde(p, '6-ingen-kontakt-med-ollama.png');
} finally {
  await b.close();
  server.closeAllConnections();
  server.close();
  app.stopp();
  await f.lukk().catch(() => {});
  rmSync(data, { recursive: true, force: true });
}
