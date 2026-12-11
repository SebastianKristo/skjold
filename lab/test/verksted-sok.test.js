// Søkeskjermen for Verksted (/verksted/sok) til Raspberry Pi: reglene (rene funksjoner), at siden krever innlogging og sender
// riktig tema, at søket den bruker gir plassering, og at Pi-oppsettet i deploy/raspberry-pi/ peker på siden og ikke har hemmeligheter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as R from '../public/js/verksted-sok-regler.js';

const DATA = mkdtempSync(join(tmpdir(), 'hl-vsok-'));
process.env.DATA_DIR = DATA;
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-vsok';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.SKJOLD76_DEMO = '0';
process.env.OCR_FALLBACK = '0';
delete process.env.OLLAMA_URL;
delete process.env.GEMINI_API_KEY;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const { default: app } = await import('../server/index.js');
test.after(() => { try { rmSync(DATA, { recursive: true, force: true }); } catch { /* */ } });

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
async function login() {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
  return r.headers.getSetCookie().map((x) => x.split(';')[0]).find((x) => x.startsWith('hl_sid='));
}

test('reglene: tall, antall, plassering, spesifikasjoner', () => {
  assert.equal(R.nbNum(1234), '1 234');
  assert.equal(R.nbNum(3.5), '3,5');
  assert.equal(R.nbNum(-2), '−2');
  assert.equal(R.qtyText({ qty: 1200, unit: 'stk' }), '1 200 stk');
  assert.equal(R.qtyText({ qty: 2.5, unit: 'm' }), '2,5 m');
  const p = { location: { row: 16, col: 1, text: 'Rutenett · Rad 16 · Skuff 1–2 · Rom 2' } };
  assert.equal(R.placeText(p), 'Rad 16 · Skuff 1–2 · Rom 2');
  assert.equal(R.placeText({ location: { row: null, text: 'Uten plass' } }), 'Uten plass');
  assert.equal(R.specsText({ specs: { r: '10 kΩ', w: '0,25 W', t: '', x: null, tol: '1 %' } }), '10 kΩ · 0,25 W · 1 %');
});

test('reglene: merking av søkeord (æøå-ufølsomt) og trygg HTML', () => {
  assert.equal(R.markHtml('Motstand 10k', 'mot'), '<mark>Mot</mark>stand 10k');
  assert.equal(R.markHtml('Lødebolt', 'lode'), '<mark>Løde</mark>bolt');
  assert.equal(R.markHtml('<b>x</b>', 'b'), '&lt;<mark>b</mark>&gt;x&lt;/<mark>b</mark>&gt;');
  assert.equal(R.markHtml('ESP32', ''), 'ESP32');
});

test('reglene: piltaster og taster', () => {
  assert.equal(R.moveSel(-1, 5, 1), 0);
  assert.equal(R.moveSel(-1, 5, -1), 4);
  assert.equal(R.moveSel(4, 5, 1), 4);
  assert.equal(R.moveSel(0, 5, -1), 0);
  assert.equal(R.moveSel(1, 10, 5), 6);
  assert.equal(R.moveSel(0, 0, 1), -1);
  assert.equal(R.keyAction({ key: 'Enter' }), 'light');
  assert.equal(R.keyAction({ key: 'Escape' }), 'clear');
  assert.equal(R.keyAction({ key: 'ArrowDown' }), 'next');
  assert.equal(R.keyAction({ key: 'a' }), null);
  assert.equal(R.keyAction({ key: 'Enter', ctrlKey: true }), null);
  assert.match(R.statusText({ q: '' }), /Bruk \+ for flere deler/);
  assert.equal(R.statusText({ q: 'xyz', total: 0 }), 'Ingen treff på «xyz»');
  assert.equal(R.statusText({ q: 'r', total: 1234 }), '1 234 treff');
  assert.match(R.statusText({ q: 'r', offline: true }), /Ingen kontakt/);
  const row = R.rowHtml({ name: 'Motstand', qty: 3, unit: 'stk', low: true, location: { row: 2, col: 3, text: 'Skap · Rad 2 · Skuff 3' } }, 0, 0, 'mot');
  assert.match(row, /class="vs-row on" aria-selected="true"/);
  assert.match(row, /<mark>Mot<\/mark>stand/);
  assert.match(row, /3 stk · lavt/);
});

test('reglene: flere deler med «+», antall, moduser og taster', () => {
  assert.deepEqual(R.parseTerms('2x esp32 + rød led +motor x3 + 220 ohm + 3 stk bc547 ++'),
    [{ text: 'esp32', qty: 2 }, { text: 'rød led', qty: 1 }, { text: 'motor', qty: 3 }, { text: '220 ohm', qty: 1 }, { text: 'bc547', qty: 3 }]);
  assert.deepEqual(R.parseTerms('  '), []);
  assert.equal(R.parseTerms(Array(30).fill('a').join('+')).length, R.MAX_LINES);
  assert.equal(R.isMulti('esp', 'finn'), false);
  assert.equal(R.isMulti('esp + led', 'finn'), true);
  assert.equal(R.isMulti('esp', 'ut'), true, 'Ta ut og Legg tilbake bruker alltid linjer');
  assert.equal(R.isMulti('', 'inn'), false);
  const P = (id) => ({ id, name: `Del ${id}` });
  assert.deepEqual(R.itemsOf([{ qty: 2, hits: [P(1)], pick: 0 }, { qty: 1, hits: [], pick: 0 }, { qty: 3, hits: [P(2), P(1)], pick: 1 }, { qty: 1, hits: [P(5)] }]),
    [{ partId: 1, qty: 5 }, { partId: 5, qty: 1 }], 'samme del slås sammen, linjer uten treff hoppes over');
  assert.equal(R.nextMode('finn'), 'ut');
  assert.equal(R.nextMode('inn'), 'finn');
  assert.equal(R.nextMode('finn', -1), 'inn');
  assert.equal(R.keyAction({ key: 'Tab' }), 'mode');
  assert.equal(R.keyAction({ key: 'Tab', shiftKey: true }), 'modePrev');
  assert.equal(R.keyAction({ key: 'F2' }), 'mode:ut');
  assert.equal(R.keyAction({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(R.keyAction({ key: '+' }), null, '+ skrives i søkefeltet');
  const lines = [{ text: 'esp32', qty: 2, hits: [P(1), P(2)], pick: 0 }, { text: 'rød led', qty: 1, hits: [P(3)], pick: 0 }];
  assert.equal(R.statusText({ q: 'x', mode: 'ut', lines, armed: true }), 'Trykk Enter igjen for å ta ut 2 deler (3 stk) · Esc avbryter');
  assert.match(R.statusText({ q: 'x', mode: 'inn', lines, armed: true }), /legge tilbake 2 deler/);
  assert.match(R.statusText({ q: 'x', mode: 'finn', lines: [...lines, { text: 'zz', qty: 1, hits: [] }] }), /^2 av 3 deler funnet · 1 uten treff/);
  assert.match(R.statusText({ q: '', mode: 'ut' }), /trekker fra lageret/);
  // Linjene: nummer i LED-fargen bare når den er gyldig hex, og annet blir ikke HTML.
  const on = R.lineHtml(lines[0], 0, 0, '#2F6BFF');
  assert.match(on, /class="vs-n farget" style="--mk:#2F6BFF"/);
  assert.match(on, /<small class="vs-alt">1\/2<\/small>/);
  assert.match(on, /2×/);
  assert.doesNotMatch(R.lineHtml(lines[0], 0, 0, 'red;background:url(x)'), /style=/);
  assert.match(R.lineHtml({ text: '<b>', qty: 1, hits: [] }, 1, 0), /Ingen treff<\/b><small class="vs-spec">«&lt;b&gt;»/);
  const res = R.resultHtml('inn', { parts: [{ name: '<i>ESP</i>', before: 1, after: 1200, low: false }] });
  assert.match(res, /Lagt tilbake/);
  assert.match(res, /&lt;i&gt;ESP/);
  assert.match(res, /1 → 1 200 stk/);
});

test('/verksted/sok krever innlogging og sender mørkt tema (lyst med ?tema=lys)', async () => {
  const r0 = await app.request('/verksted/sok', { headers: { 'x-forwarded-for': '203.0.113.10' } });
  assert.equal(r0.status, 302);
  assert.equal(r0.headers.get('location'), '/login?next=%2Fverksted%2Fsok');
  const cookie = await login();
  const r = await app.request('/verksted/sok', { headers: { cookie, 'x-forwarded-for': '203.0.113.10' } });
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<html lang="nb" data-theme="mork">/);
  assert.match(h, /src="\/assets\/js\/verksted-sok\.js(\?v=\w+)?"/);
  assert.doesNotMatch(h, /fonts\.googleapis/, 'ingen nettfonter: skal virke uten internett');
  const l = await (await app.request('/verksted/sok?tema=lys', { headers: { cookie, 'x-forwarded-for': '203.0.113.10' } })).text();
  assert.match(l, /data-theme="lys" data-hl="2c" data-mode="light"/);
  // Søket siden bruker: treff med plassering
  const A = (path, method = 'GET', body) => app.request(`/api/skjold${path}`, { method, headers: { cookie, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' }, body: body && JSON.stringify(body) }).then((x) => x.json());
  const cab = await A('/cabinets', 'POST', { name: 'Rutenett', preset: { id: 'rutenett' } });
  await A('/parts', 'POST', { name: 'Motstand 10 kΩ', cabinetId: cab.id, row: 4, col: 2, qty: 50 });
  const s = await A('/parts?q=motstand&limit=40');
  assert.equal(s.items[0].location.text, 'Rutenett · Rad 4 · Skuff 2');
  assert.equal(R.placeText(s.items[0]), 'Rad 4 · Skuff 2');
});

test('siden: tastene, tegningen og at «i dag»-klokka er Oslo-tid', () => {
  const js = read('public/js/verksted-sok.js');
  assert.match(js, /api\(`\/parts\?q=\$\{encodeURIComponent\(q\)\}&limit=\$\{LIMIT\}`\)/);
  assert.match(js, /api\('\/locate', \{ method: 'POST', json: \{ partId: p\.id \} \}\)/);
  assert.match(js, /api\('\/locate\/off', \{ method: 'POST' \}\)/);
  assert.match(js, /drawCabinet76\(cab, map, opt\)/);
  assert.match(js, /\{ marks \} : \{ sel:/, 'listevisning merker alle linjene, ellers den valgte skuffen');
  assert.match(js, /api\('\/locate', \{ method: 'POST', json: \{ partIds: ids, colors: true \} \}\)/);
  assert.match(js, /api\(mode === 'inn' \? '\/picklist\/return' : '\/picklist\/take'/);
  assert.match(js, /api\('\/picklist\/undo'/);
  assert.match(read('public/verksted-sok.html'), /id="vs-modes"/);
  assert.match(js, /timeZone: 'Europe\/Oslo'/);
  assert.match(js, /\/login\?next=\$\{encodeURIComponent\('\/verksted\/sok'\)\}/);
  assert.doesNotMatch(js, /localStorage/, 'ingenting lagres på Pi-en');
  const css = read('public/css/pages/verksted-sok.css');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b/i, 'bare tokens, ingen hex');
  assert.doesNotMatch(css, /!important/);
});

test('Raspberry Pi-oppsettet: kiosk mot /verksted/sok, ingen hemmeligheter', () => {
  const sh = read('deploy/raspberry-pi/installer.sh'), md = read('deploy/raspberry-pi/README.md');
  assert.match(sh, /^#!\/usr\/bin\/env bash/);
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /\/verksted\/sok/);
  assert.match(sh, /--kiosk/);
  assert.match(sh, /cage/);
  assert.doesNotMatch(sh, /\b(PASSWORD|PASSORD|TOKEN|SECRET|API_KEY)=/i);
  assert.match(md, /Husk enheten|husk denne enheten|Pålitelig enhet/i);
  assert.match(md, /installer\.sh/);
});
