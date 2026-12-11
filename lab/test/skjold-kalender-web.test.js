// Skjold Kalender som egen nettside: /kalender/ er kalenderen alene (som Kalender-appen), med eget navn, ikon og manifest,
// så den kan legges på hjemskjermen. /kalender (uten skråstrek) åpner fortsatt Kalender inne i Skjoldlab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = mkdtempSync(join(tmpdir(), 'hl-skjoldkal-'));
process.env.DATA_DIR = DIR;
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-32s';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
delete process.env.OLLAMA_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const { default: app } = await import('../server/index.js');
test.after(() => rmSync(DIR, { recursive: true, force: true }));

const req = (path, cookie) => app.request(path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
async function login() {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}

test('/kalender/ uten innlogging sender til innloggingen og tilbake hit', async () => {
  const r = await req('/kalender/');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/login?next=%2Fkalender%2F');
});

test('/kalender/ er Skjold Kalender: egen tittel, eget manifest og ikon, kalenderen alene', async () => {
  const cookie = await login();
  const r = await req('/kalender/', cookie);
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<title>Skjold Kalender<\/title>/);
  assert.match(h, /<meta name="apple-mobile-web-app-title" content="Skjold Kalender">/);
  assert.match(h, /<link rel="manifest" href="\/kalender\/manifest.webmanifest">/);
  assert.match(h, /<link rel="apple-touch-icon" href="\/assets\/kalender\/icons\/apple-touch-icon.png">/);
  assert.match(h, /<html lang="nb"[^>]* data-kal-app="web"/, 'kalendermodus fra første bilde');
  assert.doesNotMatch(h, /<title>Skjoldlab<\/title>/);
  // /kalender uten skråstrek er uendret: Kalender inne i Skjoldlab.
  const s = await req('/kalender', cookie);
  assert.equal(s.status, 302);
  assert.equal(s.headers.get('location'), '/#/kalender');
});

test('manifestet: Skjold Kalender med start og omfang /kalender/', async () => {
  const r = await req('/kalender/manifest.webmanifest');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/manifest\+json/);
  const m = await r.json();
  assert.equal(m.name, 'Skjold Kalender');
  assert.equal(m.start_url, '/kalender/');
  assert.equal(m.scope, '/kalender/');
  assert.equal(m.id, '/kalender/');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(join('public', i.src.replace(/^\/assets\//, ''))), `ikonet ${i.src} finnes`);
  // Skjoldlab-manifestet er uendret.
  const s = await (await req('/manifest.webmanifest')).json();
  assert.equal(s.name, 'Skjoldlab');
});

test('hl-boot: /kalender/ gir kalendermodus «web», ?app=mac er fortsatt Mac-appen', () => {
  const src = readFileSync('public/js/hl-boot.js', 'utf8');
  assert.match(src, /\/\^\\\/kalender\\\/\$\/\.test\(location\.pathname\)/);
  assert.match(src, /'web'/);
});
