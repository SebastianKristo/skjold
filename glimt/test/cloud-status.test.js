'use strict';
// Skjold Glimt og Skjold Cloud: felles utlogging av Skjold-øktene (sid og sub), sid fra id_token i økten,
// «Åpne» fra Mine tjenester (prompt=none) og at barneprofiler aldri blir administrator.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { åpne } = require('../src/db');
const { lagSkjoldLogin } = require('../src/skjold-login');

const ISS = 'https://hjem.eksempel.no';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'glimt-status-'));

test('slettSkjold: sid avslutter den Skjold-økten, bare sub avslutter alle Skjold-øktene til kontoen', () => {
  const store = åpne(tmp());
  try {
    const eier = store.brukere.lag({ brukernavn: 'eier', sub: 'sub-eier', rolle: 'admin' });
    const annen = store.brukere.lag({ brukernavn: 'annen', sub: 'sub-annen' });
    const a = store.okter.lag(eier.id, 'skjold', 60e3, 'sid-1');
    const b = store.okter.lag(eier.id, 'skjold', 60e3, 'sid-2');
    const pw = store.okter.lag(eier.id, 'passord', 60e3);
    const c = store.okter.lag(annen.id, 'skjold', 60e3, 'sid-3');
    assert.equal(store.okter.slettSkjold({ sid: 'sid-1', sub: 'sub-annen' }), 0, 'sid må høre til samme konto');
    assert.equal(store.okter.slettSkjold({ sid: 'sid-1', sub: 'sub-eier' }), 1);
    assert.equal(store.okter.finn(a), null);
    assert.ok(store.okter.finn(b));
    assert.equal(store.okter.slettSkjold({ sub: 'sub-eier' }), 1);
    assert.equal(store.okter.finn(b), null);
    assert.ok(store.okter.finn(pw), 'passordøkten røres ikke');
    assert.equal(store.okter.slettSkjold({ sid: 'sid-3' }), 1);
    assert.equal(store.okter.finn(c), null);
    assert.equal(store.okter.slettSkjold({ sub: 'ukjent' }), 0);
  } finally { store.lukk() }
});

// Falsk Skjold Cloud for innloggingen (discovery, token med id_token, userinfo).
function oppsett({ bruker = { sub: 'sub-barn', email: 'barn@eksempel.no', name: 'Barn', skjold_rolle: 'barn', barn: true }, sid = 'sid-9' } = {}) {
  const cloud = { connected: () => true, oidc: () => ({ issuer: ISS, client_id: 'skjold_x', client_secret: 'skh_x' }), issuer: () => ISS, publicUrl: () => '',
    webRedirect: async b => b + '/api/auth/skjold/callback', members: async () => [{ sub: bruker.sub, email: bruker.email, role: 'owner' }] };
  const idt = 'h.' + Buffer.from(JSON.stringify({ sid, sub: bruker.sub })).toString('base64url') + '.s';
  const fetchImpl = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/oauth/token') ? { access_token: 'at', id_token: idt }
    : String(u).endsWith('/oauth/userinfo') ? bruker : { issuer: ISS, authorization_endpoint: ISS + '/oauth/authorize', token_endpoint: ISS + '/oauth/token', userinfo_endpoint: ISS + '/oauth/userinfo' }) });
  const store = åpne(tmp()), økter = [];
  const login = lagSkjoldLogin({ store, cloud, fetchImpl, erTunnel: () => false, startØkt: (res, id, via, sikker, sid) => økter.push({ id, via, sid }) });
  let kake = '';   // nettleserens informasjonskapsel for innloggingen (skjold_flyt)
  const kall = async (sti, { utenKake = false } = {}) => {
    const out = { code: 0, h: {} };
    const res = { writeHead(c, h) { out.code = c; out.h = h || {}; return res }, end() { return res } };
    await login.håndter({ method: 'GET', headers: { host: '192.168.1.20:8686', ...(kake && !utenKake ? { cookie: kake } : {}) }, socket: {} }, res, new URL(sti, 'http://192.168.1.20:8686'));
    if (out.h['Set-Cookie']) kake = String(out.h['Set-Cookie']).split(';')[0];
    return out;
  };
  return { store, økter, kall };
}

test('innlogging: sid fra id_token følger økten, og en barneprofil blir ikke administrator (selv som første bruker)', async () => {
  const { store, økter, kall } = oppsett();
  try {
    // en tilbakelenke fra en annen nettleser (uten informasjonskapselen) godtas ikke (login-CSRF)
    const fremmed = await kall('/api/auth/skjold/start?til=/');
    const fs1 = new URL(fremmed.h.Location).searchParams.get('state');
    assert.equal((await kall('/api/auth/skjold/callback?code=c&state=' + fs1, { utenKake: true })).code, 400);
    assert.equal(økter.length, 0);
    const s = await kall('/api/auth/skjold/start?til=/');
    const state = new URL(s.h.Location).searchParams.get('state');
    const cb = await kall('/api/auth/skjold/callback?code=c&state=' + state);
    assert.equal(cb.code, 200);
    assert.equal(økter.length, 1);
    assert.equal(økter[0].sid, 'sid-9');
    assert.equal(store.brukere.hent(økter[0].id).rolle, 'bruker');
  } finally { store.lukk() }
});

test('«Åpne» fra Mine tjenester: prompt=none, og vanlig innlogging når Cloud svarer login_required', async () => {
  const { store, kall } = oppsett();
  try {
    const s = await kall('/api/auth/skjold/start?iss=' + encodeURIComponent(ISS) + '&target_link_uri=' + encodeURIComponent('http://192.168.1.20:8686/s/abc'));
    const q = new URL(s.h.Location).searchParams;
    assert.equal(q.get('prompt'), 'none');
    const cb = await kall('/api/auth/skjold/callback?error=login_required&state=' + q.get('state'));
    assert.equal(cb.code, 302);
    assert.equal(cb.h.Location, '/api/auth/skjold/start?passkey=1&til=%2Fs%2Fabc');
    const ond = await kall('/api/auth/skjold/start?iss=https://ond.eksempel.no');
    assert.equal(new URL(ond.h.Location).searchParams.get('prompt'), null);
  } finally { store.lukk() }
});

test('appen: ti feil passord gir hendelsen «innlogging-sperret» én gang, og utloggingsrutene nås uten innlogging', async t => {
  const { lagApp } = require('../src/app');
  const CS = require('../src/skjold-cloud-status');
  const hendelser = [], avsluttet = [];
  const app = lagApp({ dataDir: tmp(), env: { OLLAMA_URL: '' }, log: () => {}, hendelse: (type, d) => hendelser.push({ type, ...d }) });
  app.koble({ utlogging: CS.lagUtlogging({ issuer: () => ISS, klient: () => 'skjold_x', avslutt: async a => { avsluttet.push(a); return 1 }, nøkler: async () => [] }) });
  const server = app.server();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections && server.closeAllConnections(); server.close(); app.stopp() });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (sti, k) => fetch(base + sti, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(k) });
  assert.equal((await post('/api/oppsett', { brukernavn: 'admin', passord: 'hemmelig-passord', navn: 'Admin' })).status, 200);
  for (let i = 0; i < 12; i++) await post('/api/logg-inn', { brukernavn: 'admin', passord: 'feil' });
  assert.equal(hendelser.filter(h => h.type === 'innlogging-sperret').length, 1);
  assert.equal(hendelser[0].tunnel, false);
  // Front-channel: egen CSP som lar Skjold Cloud vise siden i en ramme.
  const r = await fetch(base + '/api/auth/skjold/frontchannel-logout?iss=' + encodeURIComponent(ISS) + '&sid=sid-5');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors https:\/\/hjem\.eksempel\.no/);
  assert.deepEqual(avsluttet, [{ sid: 'sid-5' }]);
  const b = await fetch(base + '/api/auth/skjold/backchannel-logout', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'logout_token=a.b.c' });
  assert.equal(b.status, 400);
});
