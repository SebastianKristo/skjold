// Tegner skjermene på Skjold Touch (800 × 480) til PNG, med falske svar fra enheten (demodata).
// Bygg først:  npx vite build -c vite.touch.config.ts --outDir <dist>
// Kjør:        node tools/tegn_touch.mjs <dist> <ut-mappe>
// Brukes til docs/touch/skjermbilder/. Avslutter med kode 1 ved sidefeil.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   // installert globalt i byggmiljøet

const [dist, ut] = process.argv.slice(2);
if (!dist || !ut) { console.error('Bruk: node tools/tegn_touch.mjs <dist> <ut-mappe>'); process.exit(2); }
await mkdir(ut, { recursive: true });

const TYPER = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  const sti = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const data = await readFile(join(dist, sti === '/' ? 'touch.html' : sti));
    res.writeHead(200, { 'Content-Type': TYPER[extname(sti)] || 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- demodata ----------
const status = {
  power: true, input: 'airplay', volume: 38, mute: false, bt_pairing: false, loudness: false, loudness_level: 0, voice: false,
  voice_profile: '', voice_profiles: {}, presets: [], preset: 0, auto_input: true, mix: false, usb_pc: 0, usb_names: [],
  headphones: false, hp_automute: true, overtemp: false, levels: {}, playing: true, paused: false, source: 'airplay', cover: '',
  title: 'Midnight City', artist: 'M83', album: "Hurry Up, We're Dreaming", duration: 243, position: 71, bt_device: '',
  name: 'Stue', version: '0.1.333', id: 'skjold-touch', inputs: ['airplay', 'bt', 'radio', 'spotify'], board: 'touch',
  product: 'touch', lyrion: true, station: '', airplay_device: 'iPhone', radio_now: null,
};
const smart = {
  ok: true, hub: 'Home Assistant', lock: false,
  tiles: [
    { id: 'light.stue', name: 'Taklampe', domain: 'light', on: true, kind: 'toggle', text: '80 %', tag: 'Stue', pct: 80 },
    { id: 'light.kjokken', name: 'Kjøkken', domain: 'light', on: false, kind: 'toggle', text: 'Av', tag: 'Kjøkken' },
    { id: 'switch.kaffe', name: 'Kaffetrakter', domain: 'switch', on: false, kind: 'toggle', text: 'Av', tag: 'Kjøkken' },
    { id: 'climate.stue', name: 'Varme', domain: 'climate', on: true, kind: 'climate', text: '21,5 °C', tag: 'Stue', target: 22 },
    { id: 'sensor.ute', name: 'Ute', domain: 'sensor', on: false, kind: 'info', text: '-3,2 °C', tag: 'Ute' },
    { id: 'lock.ytterdor', name: 'Ytterdør', domain: 'lock', on: true, kind: 'toggle', text: 'Låst', tag: 'Gang' },
  ],
  scenes: [{ id: 'scene.kveld', name: 'Kveld' }, { id: 'scene.film', name: 'Film' }, { id: 'scene.borte', name: 'Borte' }],
};
const alarm = { alarms: [
  { time: '06:45', days: [0, 1, 2, 3, 4], on: true, name: 'Jobb', smart: false, preset: 1, url: '', volume: 30, fade: 60 },
  { time: '09:00', days: [5, 6], on: false, name: 'Helg', smart: false, preset: 2, url: '', volume: 25, fade: 120 },
] };
const touch = { cmd: { cmd: '', arg: '', seq: 0 }, voice: { state: 'idle', text: '', reply: '' }, timere: [] };
const svar = (url) => {
  const p = new URL(url).pathname;
  if (p === '/api/status') return status;
  if (p === '/api/touch/smart') return smart;
  if (p === '/api/alarm') return alarm;
  if (p === '/api/touch') return touch;
  if (p === '/api/rom') return { rom: [{ id: 'skjold-s1', navn: 'Kontor', produkt: 's1', base: 'http://192.168.1.20:8765' }] };
  if (p === '/api/stripe') return { on: true, farge: '#D9A441', lysstyrke: 60, modus: 'puste', fart: 4, snu: true, hjul_snu: true, tilkoblet: true, aktiv: true };
  if (p === '/api/presets') return { presets: [], items: [], active: 0, lyrion: true };
  if (p === '/api/update') return { current: '0.1.333', latest: '0.1.333', available: false, running: false };
  if (p === '/api/wifi') return { ssid: 'Hjemme', signal: 72, networks: [] };
  if (p === '/api/plugins') return { plugins: [{ id: 'alarm', enabled: true, cfg: { alarms: alarm.alarms } }] };
  if (p === '/api/touch/wake') return { ok: true, alarms: [] };
  if (p === '/api/touch/morning') return { text: 'God morgen! Det er -3 grader og overskyet.' };
  // Ukjente kall: tomme lister, så skjermene ikke krasjer på .length
  return { ok: true, items: [], networks: [], shows: [], episodes: [], cameras: [], plugins: [], alarms: [], rom: [], presets: [],
    tiles: [], scenes: [], norway: [], world: [], stations: [], shelves: [], results: [], songs: [], albums: [], artists: [], playlists: [] };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 480 }, deviceScaleFactor: 1 });
const feil = [];
page.on('pageerror', (e) => feil.push(e.message));
await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/api/status') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...status, name: 'Kontor', product: 's1', board: 's1', playing: false, title: '', artist: '' }) });
  return route.abort();   // ingenting fra nettet
});
await page.route(/127\.0\.0\.1:\d+\/api\//, (route) => {
  const p = new URL(route.request().url()).pathname;
  if (p === '/api/events') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(svar(route.request().url())) });
});
await page.goto(base + '/touch.html');
await page.waitForTimeout(2500);

const NAV = [['01_spiller', 'Spiller'], ['02_hjem', 'Hjem'], ['03_smarthus', 'Smarthus'], ['04_alarm', 'Alarm'], ['05_bibliotek', 'Bibliotek'], ['06_rom', 'Rom'], ['07_oppsett', 'Oppsett']];
for (const [fil, tekst] of NAV) {
  const knapp = page.getByRole('button', { name: tekst, exact: true }).last();
  if (await knapp.count()) { await knapp.click({ timeout: 2000 }).catch(() => {}); }
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(ut, fil + '.png') });
  console.log('tegnet', fil);
}
// Oppsett → LED-stripe og volumhjul (under Skjold Touch)
const led = page.getByText('LED-stripe og volumhjul').first();
if (await led.count()) { await led.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(700); await page.screenshot({ path: join(ut, '08_led_og_volumhjul.png') }); console.log('tegnet 08_led_og_volumhjul'); }
await browser.close(); server.close();
if (feil.length) { console.error('Sidefeil:\n' + feil.join('\n')); process.exit(1); }
