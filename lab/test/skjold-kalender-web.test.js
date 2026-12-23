// Skjold Kalender som egen nettside: /kalender/ er kalenderen alene (som Kalender-appen), med eget navn, ikon og manifest,
// så den kan legges på hjemskjermen. /kalender (uten skråstrek) går hit. Skjoldlab har en egen inngang med tilbakeknapp.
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
  // /kalender uten skråstrek går også til den dedikerte siden (ikke Kalender som lag inne i Skjoldlab).
  const s = await req('/kalender', cookie);
  assert.equal(s.status, 302);
  assert.equal(s.headers.get('location'), '/kalender/');
  // Mac-appen (/kalender?app=mac) er uendret.
  const m = await req('/kalender?app=mac', cookie);
  assert.equal(m.status, 200);
});

test('Skjoldlab bruker innlogget Kalender med egen tilbakeknapp, uten å endre vanlig web', async () => {
  assert.equal((await req('/kalender/lab')).headers.get('location'), '/kalender/lab/');
  assert.equal((await req('/kalender/lab/')).headers.get('location'), '/login?next=%2Fkalender%2Flab%2F');
  const cookie = await login();
  const lab = await req('/kalender/lab/', cookie);
  assert.equal(lab.status, 200);
  assert.match(await lab.text(), /data-kal-app="web" data-kal-lab="1"/);
  assert.doesNotMatch(await (await req('/kalender/', cookie)).text(), /data-kal-lab/);
  const { apps } = await (await req('/api/apps?her=lab', cookie)).json();
  assert.equal(apps.find(a => a.id === 'kalender').url, '/kalender/lab/');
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

test('/api/apps: Skjold-tjenestene for appvelgeren, Kalender og Lab alltid med adresse', async () => {
  assert.equal((await req('/api/apps?her=kalender')).status, 401, 'bare innlogget');
  const cookie = await login();
  const r = await req('/api/apps?her=kalender', cookie);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.cloud_url, null, 'ikke koblet til Skjold Cloud i testen');
  const by = Object.fromEntries(d.apps.map((a) => [a.id, a]));
  assert.equal(by.kalender.url, '/kalender/');
  assert.equal(by.kalender.her, true);
  assert.equal(by.lab.url, '/');
  assert.equal(by.musikk.url, null, 'uten Skjold Cloud er de andre nedtonet');
  assert.ok(d.apps.every((a) => !('kind' in a)));
});

test('byggTjenester: naboene fra Skjold Cloud gir adressene, offentlig før lokal, Kontor gjennom Drive', async () => {
  const { byggTjenester } = await import('../server/cloud/tjenester.js');
  const l = byggTjenester('lab', 'https://hjem.eksempel.no/', [
    { kind: 'skjold-musikk', urls: { remote: '', local: ['http://192.168.1.20:4747'] } },
    { kind: 'skjold-drive', urls: { remote: 'https://drive.eksempel.no', local: ['http://192.168.1.20:8484'] } },
  ]);
  const by = Object.fromEntries(l.apps.map((a) => [a.id, a]));
  assert.equal(l.cloud_url, 'https://hjem.eksempel.no');
  assert.equal(by.musikk.url, 'http://192.168.1.20:4747');
  assert.equal(by.drive.url, 'https://drive.eksempel.no');
  assert.equal(by.kontor.url, 'https://drive.eksempel.no/kontor/ny');
  assert.equal(by.cloud.url, 'https://hjem.eksempel.no/konto/?side=cloud');
  assert.equal(by.konto.url, 'https://hjem.eksempel.no/konto/');
  assert.equal(by.lab.her, true);
  assert.equal(by.kalender.her, undefined);
  assert.equal(by.media.url, null);
  assert.equal(by.huske.url, '/huske/', 'uten egen Huske-tjeneste: Huske i Skjoldlab');
});

test('byggTjenester: Skjold Huske som egen tjeneste går foran /huske/ i Skjoldlab', async () => {
  const { byggTjenester } = await import('../server/cloud/tjenester.js');
  const l = byggTjenester('huske', 'https://hjem.eksempel.no', [{ kind: 'skjold-huske', urls: { remote: 'https://huske.eksempel.no', local: ['http://192.168.1.20:8383'] } }]);
  const h = l.apps.find((a) => a.id === 'huske');
  assert.equal(h.url, 'https://huske.eksempel.no/huske/');
  assert.equal(h.her, true);
});

test('innganger: #/kalender i Skjoldlab åpner /kalender/lab/ med samme understi', async () => {
  const k = await import('../public/js/kalender-adresse.js');
  assert.equal(k.dedikertUrl('#/kalender'), '/kalender/lab/#/kalender');
  assert.equal(k.dedikertUrl('#/kalender/dag/2026-12-24'), '/kalender/lab/#/kalender/dag/2026-12-24');
  assert.equal(k.dedikertUrl('#/kalender/bursdager'), '/kalender/lab/#/kalender/bursdager');
  assert.equal(k.dedikertUrl('#/kalender?settings=kal'), '/kalender/lab/#/kalender?settings=kal');
  assert.equal(k.erKalenderHash('#/kalenderx'), false);
  assert.equal(k.erKalenderHash('#/oversikt'), false);
  const doc = (app) => ({ documentElement: { dataset: app ? { kalApp: app } : {} } });
  const ls = (v) => ({ getItem: () => v });
  assert.equal(k.tilDedikert(doc(''), ls(null)), true, 'standard: egen side');
  assert.equal(k.tilDedikert(doc(''), ls('1')), true);
  assert.equal(k.tilDedikert(doc(''), ls('0')), false, '«Med toppmeny» blir i Skjoldlab');
  assert.equal(k.tilDedikert(doc('web'), ls(null)), false, 'allerede på /kalender/');
  assert.equal(k.tilDedikert(doc('mac'), ls(null)), false, 'Mac-appen');
  const app = readFileSync('public/js/app.js', 'utf8');
  assert.match(app, /function tilKalender\(\)/);
  assert.match(app, /function navigate\(\) \{\n  if \(tilKalender\(\)\) return;/);
  assert.match(app, /function renderRoute\(\) \{[\s\S]{0,400}if \(tilKalender\(\)\) return;/);
  const tb = readFileSync('public/js/kalender-oppsett.js', 'utf8');
  assert.doesNotMatch(tb, /data-k-closecal/, 'ingen × (lukk kalenderen) i verktøylinja');
  assert.match(tb, /data-kt-plass/, 'plassen til appvelgeren og profilen');
  const topp = readFileSync('public/js/kalender-topp.js', 'utf8');
  for (const t of ['Konto og sikkerhet', 'Innstillinger', 'Logg ut', 'lagAppvelgerKnapp', '/api/apps?her=kalender']) assert.ok(topp.includes(t), t);
});
