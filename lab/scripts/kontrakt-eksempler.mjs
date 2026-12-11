// Lager eksempelsvar for kontrakten (shared/schemas/eksempler/*.json) fra serveren med eksempeldata (MOCK_DATA=1), samme oppsett
// som test/kontrakt-schemas.test.js. Appene dekoder eksemplene i sine egne tester (iOS: HomelabTests/ContractDecodingTests), så
// DTO-ene følger det serveren faktisk sender. test/kontrakt-eksempler.test.js sjekker at hvert eksempel følger skjemaet sitt.
//
//   node scripts/kontrakt-eksempler.mjs           (skriver fila for hvert endepunkt i shared/schemas/endpoints.json + /api/dates/parse)
//
// Tokenet i innloggingssvaret byttes ut med en fast tekst (ingen hemmeligheter i repoet).
//
// Klokka står fast på mandag 16.11.2026 kl. 09:00 Oslo-tid (samme «nå» som datotolkingen nederst), så to kjøringer gir de samme
// filene: eksempeldataene (vær, kalender, gjøremål, utløpstider) regnes fra «nå». Tidtakere (setTimeout) bruker ikke Date og går
// som vanlig.
const FIXED_NOW = Date.parse('2026-11-16T09:00:00+01:00');
const RealDate = Date;
globalThis.Date = class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED_NOW); else super(...a); }
  static now() { return FIXED_NOW; }
};
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMAS = join(ROOT, 'shared', 'schemas');
const OUT = join(SCHEMAS, 'eksempler');

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-kontrakt-eksempler-'));
process.on('exit', () => { try { rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ } });
process.env.SESSION_SECRET = 'eksempel-secret-eksempel-secret-eksempel';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.OCR_FALLBACK = '0';
delete process.env.OLLAMA_URL;
delete process.env.GEMINI_API_KEY;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('eksempelpassord1');
globalThis.fetch = async () => { throw new TypeError('fetch failed'); };

const { default: app } = await import('../server/index.js');
const INDEX = JSON.parse(readFileSync(join(SCHEMAS, 'endpoints.json'), 'utf8'));
const CREDS = { username: 'sebastian', password: 'eksempelpassord1' };

async function req(path, { method = 'GET', token, body } = {}) {
  const headers = { 'x-forwarded-for': '203.0.113.7' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: JSON.parse(await r.text()) };
}

const login = await req('/finans/api/login', { method: 'POST', body: { ...CREDS, deviceName: 'Kontrakteksempel' } });
const token = login.body.token;
mkdirSync(OUT, { recursive: true });

// Lange lister kortes ned til 4 elementer, så eksemplene er små nok til å lese (formen er den samme).
const trim = (v) => (Array.isArray(v) ? v.slice(0, 4).map(trim) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x)])) : v);
// Tilfeldige verdier (webhook-hemmeligheten i adressene, token-id-ene) byttes med faste tekster, så kjøringene blir like og ingen
// hemmelighet havner i repoet.
const tokenIds = new Map();
const fixRandom = (v, key = '') => {
  if (Array.isArray(v)) return v.map((x) => fixRandom(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixRandom(x, k)]));
  if (typeof v === 'string') return v.replace(/([?&]token=)[^&\s"]+/g, '$1EKSEMPEL');
  return v;
};
const fixTokenIds = (list) => list.map((t) => {
  if (!tokenIds.has(t.id)) tokenIds.set(t.id, `eksempel${tokenIds.size + 1}`);
  return { ...t, id: tokenIds.get(t.id) };
});
const write = (schema, body) => {
  const name = basename(schema).replace('.schema.json', '.json');
  let out = fixRandom(trim(body));
  if (name === 'tokens.json' && Array.isArray(out)) out = fixTokenIds(out);
  writeFileSync(join(OUT, name), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${name}`);
};

// Skjold Cloud (GET /api/admin/cloud/status): en lagret kobling, så eksempelet viser begge tjenestene koblet, kontoen, «Sist sendt»
// og en feil for Kalender. Ingenting sendes til Skjold Cloud (statusen leser bare det som er lagret), og hemmeligheten er en fast tekst.
{
  const { kv, OWNER } = await import('../server/db.js');
  const { sealSecret } = await import('../server/settings.js');
  const konto = { email: 'eier@eksempel.no', name: 'Eier' };
  const kobling = (serverId) => ({ serverId, hemmelighet: sealSecret('eksempel-ikke-en-hemmelighet'), konto, kobletAt: FIXED_NOW - 3 * 864e5, auto: true });
  kv.set(OWNER, 'skjold_cloud', {
    instanser: {}, kalender: true, servere: { lab: kobling('srv_eksempel1'), kalender: kobling('srv_eksempel2') },
    meldt: {
      lab: { at: FIXED_NOW - 2 * 3600e3, ok: true, status: 200, fp: 'eksempel', feil: '' },
      kalender: { at: FIXED_NOW - 2 * 3600e3, ok: false, status: 503, fp: 'eksempel', feil: 'Skjold Cloud svarte ikke (HTTP 503)' },
    },
  });
}

// Adressene i Skjold Cloud-eksempelet er faste eksempeladresser (ikke maskinens egne), bare for det ene kallet.
const CLOUD_ENV = { PUBLIC_URL: 'https://lab.eksempel.no', LOCAL_URL: 'http://192.168.1.20:3000', SKJOLD_TAILSCALE_URL: 'http://skjoldlab.tailnet-eksempel.ts.net:3000' };
async function medEnv(env, fn) {
  const gml = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(gml)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}

for (const e of INDEX.endpoints) {
  const r = e.path === '/finans/api/login'
    ? await req(e.path, { method: 'POST', body: { ...CREDS, deviceName: 'Kontrakteksempel 2' } })
    : e.path === '/api/admin/cloud/status'
      ? await medEnv(CLOUD_ENV, () => req(e.path, { token }))
      : await req(e.path, { method: e.method, token: e.auth === 'none' ? undefined : token });
  if (r.status !== 200) throw new Error(`${e.path}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  if (r.body && typeof r.body.token === 'string') r.body.token = 'fh_EKSEMPEL-ikke-et-ekte-token';
  write(e.schema, r.body);
}
// POST /api/dates/parse er ikke en GET i endpoints.json; eksempelet har fast «nå», så datoen er stabil.
const parse = await req('/api/dates/parse', { method: 'POST', token, body: { text: 'frisør fredag 14.30', now: '2026-11-16T09:00:00+01:00' } });
if (parse.status !== 200) throw new Error(`/api/dates/parse: ${parse.status}`);
write('api/dates-parse.schema.json', parse.body);
// POST /finans/api/receipts/scan (multipart, ikke i endpoints.json): en kvittering der totalen ikke stemmer med varelinjene, så
// eksempelet viser «feil» per steg. Ingen OCR her (Mac-OCR uten nøkkel, Tesseract «mangler»), og visjonsmodellen er byttet med
// et fast svar, så ingenting går til nett eller modell. Klokka står fast (ms = 0), og kvitterings-id-en byttes med en fast tekst.
{
  const fdb = await import('../server/finans/db.js');
  const chain = await import('../server/finans/receipts/chain.js');
  const tess = await import('../server/finans/receipts/engines/tesseract.js');
  fdb.saveSettings({ receipts48: { macOcr: true, tesseract: true, deviceOcr: true, deviceParse: true, compareMac: true } }, 'owner');
  tess._setTesseract48({ tools: async () => ({ tesseract: null }) });
  chain._setReceiptVision55(async () => ({ model: 'visjonsmodell', data: { merchant: 'REMA 1000', org_number: null, date: '2026-11-14', time: '17:42', currency: 'NOK',
    items: [{ description: 'KAFFE 500G', quantity: null, unit_price: null, amount: 89.9 }, { description: 'BLEIER', quantity: null, unit_price: null, amount: 737.61 }],
    discounts: [], subtotal: null, vat: [], total: 899, payment_method: 'BankAxept', category_suggestion: 'Mat og dagligvarer' } }));
  const fd = new FormData();
  fd.append('image', new Blob([Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')], { type: 'image/jpeg' }), 'kvittering.jpg');
  const r = await app.request('/finans/api/receipts/scan', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.7', authorization: `Bearer ${token}` }, body: fd });
  const body = JSON.parse(await r.text());
  if (r.status !== 201) throw new Error(`/finans/api/receipts/scan: ${r.status} ${JSON.stringify(body).slice(0, 200)}`);
  chain._setReceiptVision55(null); tess._setTesseract48(null);
  const fixed = JSON.parse(JSON.stringify(body).replaceAll(body.receipt_id, 'eksempel-kvittering'));
  writeFileSync(join(OUT, 'receipts-scan.json'), `${JSON.stringify(fixRandom(fixed), null, 2)}\n`);
  console.log('receipts-scan.json');
}
// Feilformen (common/error.schema.json): utløpt/ugyldig token.
const err = await req('/api/me', { token: 'fh_pat_ugyldigugyldigugyldigugyldig' });
writeFileSync(join(OUT, 'error.json'), `${JSON.stringify(err.body, null, 2)}\n`);
console.log('error.json');
process.exit(0);
