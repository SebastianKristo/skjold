// Skjold-kontoen per bruker (server/cloud/konto.js) mot en falsk Skjold Cloud: koblingen er bare identitet. Den krever en økt fra
// før, callback-en godtas bare i samme økt, den lager aldri en økt eller pålitelig enhet, og én Skjold-konto hører til én bruker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-skjold-konto-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-konto';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.SKJOLD_TAILSCALE_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const cloud = await import('../server/cloud/kobling.js');
const konto = await import('../server/cloud/konto.js');
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');
const { createUser } = await import('../server/auth/session.js');

const KLIENT_HEMMELIGHET = 'oidc-klienthemmelighet-1234567890';
const F = { kall: [], sub: 'sub_sebastian_abcdef', feilToken: false };
cloud._setCloudFetch(async (url, init = {}) => {
  const u = new URL(url);
  assert.equal(u.origin, 'https://cloud.eksempel.no');
  F.kall.push({ sti: u.pathname, init });
  const svar = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/.well-known/openid-configuration') return svar({ issuer: 'https://cloud.eksempel.no', authorization_endpoint: 'https://cloud.eksempel.no/oauth/authorize', token_endpoint: 'https://cloud.eksempel.no/oauth/token', userinfo_endpoint: 'https://cloud.eksempel.no/oauth/userinfo' });
  if (u.pathname === '/oauth/token') {
    const b = new URLSearchParams(init.body);
    if (F.feilToken || b.get('code') !== 'kode-fra-cloud' || b.get('client_secret') !== KLIENT_HEMMELIGHET || !b.get('code_verifier')) return svar({ error: 'invalid_grant' }, 400);
    return svar({ access_token: 'at_123', token_type: 'Bearer', id_token: 'x.y.z' });
  }
  if (u.pathname === '/oauth/userinfo') return svar({ sub: F.sub, email: 'eier@eksempel.no', name: 'Eier' });
  return svar({}, 200);
});

const login = async (username, password) => {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
};
const cookie = await login('sebastian', 'testpassord1');
createUser({ username: 'kari', password: 'karipassord1' });
const kariCookie = await login('kari', 'karipassord1');
const R = (path, { c = cookie, method = 'GET', origin = 'https://lab.eksempel.no' } = {}) => app.request(new Request(`${origin}/api/me/skjold-konto${path}`, { method, headers: c ? { cookie: c } : {} }));

test('uten OIDC-klient: ikke klar, og admin får beskjed om å koble på nytt', async () => {
  const r = await (await R('')).json();
  assert.equal(r.klar, false);
  assert.equal(r.koblet, false);
  assert.match(r.grunn, /ikke koblet til Skjold Cloud/);
  assert.equal((await R('', { c: '' })).status, 401);
});

test('start: krever økt, sender til Skjold Cloud med PKCE og en registrert tilbake-adresse; hemmeligheten sendes aldri ut', async () => {
  kv.set(OWNER, 'skjold_cloud', { instanser: {}, servere: { lab: { serverId: 'srv_1', hemmelighet: sealSecret('sks_1'), kobletAt: Date.now(), oidc: { issuer: 'https://cloud.eksempel.no', clientId: 'skjold_lab1', hemmelighet: sealSecret(KLIENT_HEMMELIGHET) } } }, meldt: {}, kalender: false });
  const st = await (await R('')).json();
  assert.equal(st.klar, true);
  assert.ok(!JSON.stringify(st).includes(KLIENT_HEMMELIGHET));
  const adm = await app.request('/api/admin/cloud', { headers: { cookie } });
  assert.ok(!(await adm.text()).includes(KLIENT_HEMMELIGHET), 'klienthemmeligheten når aldri frontend');

  const r = await R('/start');
  assert.equal(r.status, 302);
  const til = new URL(r.headers.get('location'));
  assert.equal(til.origin + til.pathname, 'https://cloud.eksempel.no/oauth/authorize');
  assert.equal(til.searchParams.get('client_id'), 'skjold_lab1');
  assert.equal(til.searchParams.get('redirect_uri'), 'https://lab.eksempel.no/api/me/skjold-konto/callback');
  assert.equal(til.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(til.searchParams.get('state'));
  assert.ok(!til.search.includes(KLIENT_HEMMELIGHET));
  // Lokal adresse: tilbake til den lokale adressen (der økten er).
  const tunnel = await R('/start', { origin: 'http://lab.eksempel.no' });
  assert.equal(new URL(tunnel.headers.get('location')).searchParams.get('redirect_uri'), 'https://lab.eksempel.no/api/me/skjold-konto/callback');
  const lokal = new URL((await R('/start', { origin: 'http://192.168.1.20:3000' })).headers.get('location'));
  assert.equal(lokal.searchParams.get('redirect_uri'), 'http://192.168.1.20:3000/api/me/skjold-konto/callback');
  // En ukjent vert sendes ikke videre (Host kan ikke styre hvor koden går).
  const ukjent = await R('/start', { origin: 'https://angriper.eksempel.no' });
  assert.equal(ukjent.status, 400);
  // Uten økt: ingen flyt.
  assert.equal((await R('/start', { c: '' })).status, 401);
});

const startState = async (c = cookie) => new URL((await R('/start', { c })).headers.get('location')).searchParams.get('state');

test('callback: bare i samme økt, lager aldri en økt, og kobler Skjold-kontoen til brukeren', async () => {
  // Uten økt: feilside, ingen cookie.
  const s0 = await startState();
  const uten = await R(`/callback?state=${s0}&code=kode-fra-cloud`, { c: '' });
  assert.equal(uten.status, 401);
  assert.equal(uten.headers.get('set-cookie'), null, 'callback-en logger aldri inn');
  // En annen brukers økt: avvist (lenken fra noen andre kan ikke koble deres konto til din bruker).
  const s1 = await startState();
  assert.equal((await R(`/callback?state=${s1}&code=kode-fra-cloud`, { c: kariCookie })).status, 403);
  // Ukjent state.
  assert.equal((await R('/callback?state=feil&code=kode-fra-cloud')).status, 400);
  // Riktig.
  const s2 = await startState();
  const ok = await R(`/callback?state=${s2}&code=kode-fra-cloud`);
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get('location'), '/#/innstillinger/konto');
  assert.equal(ok.headers.get('set-cookie'), null, 'ingen ny økt og ingen pålitelig enhet');
  const tok = F.kall.find((k) => k.sti === '/oauth/token');
  assert.equal(new URLSearchParams(tok.init.body).get('redirect_uri'), 'https://lab.eksempel.no/api/me/skjold-konto/callback');
  const st = await (await R('')).json();
  assert.equal(st.koblet, true);
  assert.equal(st.konto.email, 'eier@eksempel.no');
  assert.ok(!('sub' in st.konto), 'sub vises ikke i nettleseren');
  assert.equal(konto.brukerForSub(F.sub), 'owner');
  // Samme state to ganger: avvist.
  assert.equal((await R(`/callback?state=${s2}&code=kode-fra-cloud`)).status, 400);
});

test('én Skjold-konto per bruker, og koble fra', async () => {
  const s = await startState(kariCookie);
  const r = await R(`/callback?state=${s}&code=kode-fra-cloud`, { c: kariCookie });
  assert.equal(r.status, 409, 'kontoen er allerede koblet til Sebastian');
  assert.equal((await (await R('', { c: kariCookie })).json()).koblet, false);
  F.feilToken = true;
  const s3 = await startState(kariCookie);
  assert.equal((await R(`/callback?state=${s3}&code=kode-fra-cloud`, { c: kariCookie })).status, 502);
  F.feilToken = false;
  assert.equal((await R('', { method: 'DELETE' })).status, 200);
  assert.equal((await (await R('')).json()).koblet, false);
  assert.equal(konto.brukerForSub(F.sub), null);
});
