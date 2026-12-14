// «Sett opp med Skjold», «Logg inn med Skjold» (web og appene) og app-token med passord, mot en falsk Skjold Cloud (ingen nettkall).
// Samme flyt som i Skjold Torden (torden/test/oppsett-skjold.test.js), pluss appinnloggingen fra Skjoldlab:
// /api/auth/skjold/start?client=huske&redirect=huske://auth → huske://auth?code&state → POST /api/auth/token (PKCE).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

process.env.HUSKE_DB = ':memory:';
process.env.NODE_ENV = 'test';
const require = createRequire(import.meta.url);
const { createCloud } = require('../src/skjold/cloud.cjs');
const { lagSkjoldLogin } = require('../src/skjold/skjold-login.cjs');
const { lagApp, appForesporsel } = await import('../src/app.js');

const ISS = 'https://hjem.eksempel.no';
const HEMMELIG = 'tjener-hemmelighet-som-aldri-skal-ut';
const ENHETSKODE = 'enhetskode-som-aldri-skal-ut';
const sky = { godkjent: false, starter: 0, pair: [] };
sky.fetch = async (url, o = {}) => {
  const u = new URL(url), m = o.method || 'GET';
  const svar = (status, data) => ({ ok: status < 300, status, json: async () => data });
  if (u.pathname === '/api/cloud/pair/start' && m === 'POST') {
    sky.starter++; sky.pair.push(JSON.parse(o.body || '{}'));
    return svar(200, { device_code: ENHETSKODE, user_code: 'HUSK-' + (1000 + sky.starter), verification_uri: ISS + '/koble',
      verification_uri_complete: ISS + '/koble?kode=HUSK-' + (1000 + sky.starter), expires_in: 600, interval: 600 });
  }
  if (u.pathname === '/api/cloud/pair/poll' && m === 'POST') {
    if (!sky.godkjent) return svar(428, { error: 'authorization_pending' });
    return svar(200, { server_id: 'srv_1', server_secret: HEMMELIG, oidc: { client_id: 'klient', client_secret: 'klienthemmelighet', issuer: ISS },
      account: { sub: 'eier-sub', email: 'kari@eksempel.no', name: 'Kari' }, remote: { enabled: false } });
  }
  if (u.pathname === '/api/cloud/servers/srv_1/members') return svar(200, { members: [{ sub: 'eier-sub', email: 'kari@eksempel.no', role: 'owner' }] });
  if (u.pathname.startsWith('/api/cloud/servers/')) return svar(200, {});
  if (u.pathname === '/oauth/token') return svar(200, { access_token: 'tilgang' });
  if (u.pathname === '/oauth/userinfo') return svar(200, { sub: 'eier-sub', email: 'kari@eksempel.no', name: 'Kari Nordmann' });
  return svar(404, {});
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'huske-oppsett-'));
const cloud = createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: ISS }, fetchImpl: sky.fetch, log: () => {}, hjerteslagMs: 0 });
const app = lagApp({ log: () => {}, cloud });
app.koble({ skjoldLogin: lagSkjoldLogin({ store: app.store, cloud, startØkt: app.startØkt, erTunnel: app.erTunnel, fetchImpl: sky.fetch, appForesporsel, appKode: app.appKode }) });
const server = app.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
after(() => new Promise((r) => { cloud.stop(); app.stopp(); server.close(r); fs.rmSync(dir, { recursive: true, force: true }); }));
const k = async (metode, sti, kropp, hoder = {}) => {
  const r = await fetch(base + sti, { method: metode, redirect: 'manual', headers: { 'content-type': 'application/json', ...hoder }, body: kropp === undefined ? undefined : JSON.stringify(kropp) });
  const tekst = await r.text();
  let data; try { data = JSON.parse(tekst); } catch { data = tekst; }
  return { status: r.status, data, tekst, hoder: r.headers };
};
const pkce = () => { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, cc: crypto.createHash('sha256').update(verifier).digest('base64url') }; };

test('discovery: appene ser at serveren er Huske, og om «Logg inn med Skjold» er på', async () => {
  const d = (await k('GET', '/api/discovery')).data;
  assert.equal(d.app, 'huske');
  assert.equal(d.skjoldInnlogging, false);
  assert.equal(d.oppsett, true);
});

test('«Sett opp med Skjold»: kode, godkjenning, innlogging og administrator', async () => {
  let o = (await k('GET', '/api/oppstart')).data;
  assert.equal(o.oppsett, true);
  assert.equal(o.skjoldOppsett, true);
  assert.equal((await k('GET', '/api/oppsett/skjold')).data.tilstand, 'ingen');
  const start = await k('POST', '/api/oppsett/skjold', {});
  assert.equal(start.status, 200);
  assert.equal(start.data.tilstand, 'pending');
  assert.match(start.data.kode, /^HUSK-\d+$/);
  assert.equal(start.data.lenkeMedKode, ISS + '/koble?kode=' + start.data.kode);
  assert.ok(!start.tekst.includes(ENHETSKODE), 'device_code skal aldri ut');
  assert.equal(sky.pair[0].kind, 'skjold-huske');
  assert.deepEqual(sky.pair[0].remote, { name: 'huske' }, 'Skjold-adressen huske.skjold-lab.com');
  assert.equal((await k('POST', '/api/oppsett/skjold', {})).data.kode, start.data.kode);
  assert.equal((await k('POST', '/api/oppsett/skjold', {}, { origin: 'https://ondsinnet.eksempel.no' })).status, 403);
  assert.equal((await k('POST', '/api/oppsett/skjold', {}, { 'cf-ray': 'x' })).status, 403);
  assert.equal((await k('POST', '/api/cloud/kode', {})).status, 401);

  sky.godkjent = true;
  await cloud.pollCode();
  const koblet = await k('GET', '/api/oppsett/skjold');
  assert.deepEqual(koblet.data, { tilstand: 'koblet', klar: true });
  assert.ok(!koblet.tekst.includes(HEMMELIG));
  o = (await k('GET', '/api/oppstart')).data;
  assert.equal(o.skjold, true);
  assert.equal((await k('GET', '/api/discovery')).data.skjoldInnlogging, true);

  const st = await k('GET', '/api/auth/skjold/start?til=%2Fhuske%2F');
  assert.equal(st.status, 302);
  const til = new URL(st.hoder.get('location'));
  assert.equal(til.origin + til.pathname, ISS + '/oauth/authorize');
  const flyt = st.hoder.get('set-cookie').split(';')[0];
  const cb = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + encodeURIComponent(til.searchParams.get('state')), undefined, { cookie: flyt });
  assert.equal(cb.status, 200);
  const økt = cb.hoder.get('set-cookie').split(';')[0];
  const meg = (await k('GET', '/api/meg', undefined, { cookie: økt })).data.bruker;
  assert.equal(meg.id, 'owner');
  assert.equal(meg.role, 'admin');
  assert.equal(meg.skjold, true);
  // Standardlistene eies av den første brukeren.
  const h = (await k('GET', '/api/huske', undefined, { cookie: økt })).data;
  assert.ok(h.lists.some((l) => l.id === 'hjem'));
  assert.equal((await k('GET', '/api/oppsett/skjold')).status, 409);
  assert.equal((await k('POST', '/api/oppsett', { brukernavn: 'x', passord: 'passord123' })).status, 409);
  // Passord for senere (og app-innlogging med passord).
  assert.equal((await k('POST', '/api/meg/passord', { nytt: 'hemmelig-passord' }, { cookie: økt })).status, 200);
});

test('«Logg inn med Skjold» i appen: huske://auth med engangskode, PKCE og token', async () => {
  const { verifier, cc } = pkce();
  const state = 'tilstand-123456';
  const ugyldig = await k('GET', `/api/auth/skjold/start?client=huske&redirect=${encodeURIComponent('https://ondsinnet.eksempel.no')}&state=${state}&cc=${cc}`);
  assert.equal(ugyldig.status, 400);
  const st = await k('GET', `/api/auth/skjold/start?client=huske&redirect=${encodeURIComponent('huske://auth')}&state=${state}&cc=${cc}&cc_method=S256`);
  assert.equal(st.status, 302);
  const til = new URL(st.hoder.get('location'));
  const flyt = (st.hoder.get('set-cookie') || '').split(';')[0];
  const cb = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + encodeURIComponent(til.searchParams.get('state')), undefined, flyt ? { cookie: flyt } : {});
  assert.equal(cb.status, 302);
  const tilbake = new URL(cb.hoder.get('location'));
  assert.equal(tilbake.protocol + '//' + tilbake.host, 'huske://auth');
  assert.equal(tilbake.searchParams.get('state'), state);
  assert.equal(cb.hoder.get('set-cookie'), null, 'ingen økt i nettleseren for appen');
  const code = tilbake.searchParams.get('code');
  assert.equal((await k('POST', '/api/auth/token', { code, code_verifier: 'feil'.repeat(11), client: 'huske', redirect: 'huske://auth' })).status, 400);
  assert.equal((await k('POST', '/api/auth/token', { code, code_verifier: verifier, client: 'huske', redirect: 'huske://auth' })).status, 400, 'engangs');

  // En ny runde, riktig denne gangen.
  const p2 = pkce();
  const st2 = await k('GET', `/api/auth/skjold/start?client=huske&redirect=${encodeURIComponent('huske://auth')}&state=${state}&cc=${p2.cc}`);
  const til2 = new URL(st2.hoder.get('location'));
  const cb2 = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + encodeURIComponent(til2.searchParams.get('state')), undefined, { cookie: (st2.hoder.get('set-cookie') || '').split(';')[0] });
  const code2 = new URL(cb2.hoder.get('location')).searchParams.get('code');
  const t = await k('POST', '/api/auth/token', { code: code2, code_verifier: p2.verifier, client: 'huske', redirect: 'huske://auth', device: 'iPhone' });
  assert.equal(t.status, 200, t.tekst);
  assert.match(t.data.token, /^hk_/);
  assert.equal(t.data.user.username, 'kari');
  const auth = { authorization: 'Bearer ' + t.data.token };
  assert.equal((await k('GET', '/api/huske', undefined, auth)).status, 200);
  assert.equal((await k('GET', '/api/notify/pending?since=0', undefined, auth)).status, 200);
  const enheter = (await k('GET', '/api/meg/enheter', undefined, auth)).data.enheter;
  assert.ok(enheter.some((e) => e.via === 'skjold' && /Huske/.test(e.navn)));
});

test('App-token med passord: /finans/api/login som i Skjoldlab, sanntid og utlogging', async () => {
  assert.equal((await k('POST', '/finans/api/login', { username: 'kari', password: 'feil-passord' })).status, 401);
  const r = await k('POST', '/finans/api/login', { username: 'kari', password: 'hemmelig-passord', deviceName: 'Pixel' });
  assert.equal(r.status, 200);
  assert.match(r.data.token, /^hk_/);
  assert.equal(r.data.user.username, 'kari');
  const r2 = await k('POST', '/finans/api/auth/token', { username: 'kari', password: 'hemmelig-passord' });
  assert.equal(r2.status, 200);
  const auth = { authorization: 'Bearer ' + r.data.token };
  // Sanntid med Bearer i ?token (appene sender også headeren).
  const meldinger = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/ws?token=${encodeURIComponent(r.data.token)}`);
  await new Promise((ok, nei) => { ws.onopen = ok; ws.onerror = nei; });
  ws.onmessage = (e) => meldinger.push(JSON.parse(e.data));
  const ny = await k('POST', '/api/huske/add', { text: 'ring mor i morgen kl 10' }, auth);
  assert.equal(ny.status, 201, ny.tekst);
  await new Promise((r3) => setTimeout(r3, 150));
  assert.ok(meldinger.some((m) => m.type === 'tasks' && m.action === 'created'), JSON.stringify(meldinger));
  ws.close();
  assert.equal((await k('POST', '/finans/api/auth/logout', undefined, auth)).status, 200);
  assert.equal((await k('GET', '/api/huske', undefined, auth)).status, 401);
  // Uten innlogging avvises sanntid.
  const avvist = new WebSocket(`${base.replace('http', 'ws')}/api/ws?token=feil`);
  await new Promise((ok) => { avvist.onerror = ok; avvist.onclose = ok; });
});

test('Brukere: bare administratoren, og den siste administratoren kan ikke fjernes', async () => {
  const inn = await k('POST', '/api/logg-inn', { brukernavn: 'kari', passord: 'hemmelig-passord' });
  const økt = { cookie: inn.hoder.get('set-cookie').split(';')[0] };
  const ny = await k('POST', '/api/admin/brukere', { brukernavn: 'ola', passord: 'ola-passord', navn: 'Ola' }, økt);
  assert.equal(ny.status, 201);
  const ola = await k('POST', '/api/logg-inn', { brukernavn: 'ola', passord: 'ola-passord' });
  const olaØkt = { cookie: ola.hoder.get('set-cookie').split(';')[0] };
  assert.equal((await k('GET', '/api/admin/brukere', undefined, olaØkt)).status, 403);
  assert.equal((await k('DELETE', '/api/admin/brukere/owner', undefined, økt)).status, 409);
  assert.equal((await k('DELETE', `/api/admin/brukere/${ny.data.bruker.id}`, undefined, økt)).status, 200);
  // Home Assistant: tokenet sendes aldri tilbake.
  const ha = await k('PUT', '/api/admin/ha', { url: 'http://192.168.1.20:8123/', token: 'langtidstoken' }, økt);
  assert.equal(ha.data.url, 'http://192.168.1.20:8123');
  assert.equal(ha.data.harToken, true);
  assert.ok(!ha.tekst.includes('langtidstoken'));
});
