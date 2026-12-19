// «Sett opp med Skjold»: en ny server kobles til Skjold Cloud med kode fra førstegangsoppsettet, uten SKJOLD_CLOUD_KEY.
// Skjold Cloud er falsk her (ingen nettkall). Rutene skal bare være åpne før første bruker finnes og før serveren er koblet.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { lagApp } = require('../src/app');
const { createCloud } = require('../src/cloud');
const { lagSkjoldLogin } = require('../src/skjold-login');

const ISS = 'https://hjem.eksempel.no';
const HEMMELIG = 'tjener-hemmelighet-som-aldri-skal-ut';
const ENHETSKODE = 'enhetskode-som-aldri-skal-ut';

/** En falsk Skjold Cloud: pair/start, pair/poll, hjerteslaget, medlemmene og OIDC (token og userinfo). */
function falskSky() {
  const sky = { godkjent: false, starter: 0 };
  sky.fetch = async (url, o = {}) => {
    const u = new URL(url), m = o.method || 'GET';
    const svar = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (u.pathname === '/api/cloud/pair/start' && m === 'POST') {
      sky.starter++;
      return svar(200, { device_code: ENHETSKODE, user_code: 'TORD-' + (1000 + sky.starter), verification_uri: ISS + '/koble',
        verification_uri_complete: ISS + '/koble?kode=TORD-' + (1000 + sky.starter), expires_in: 600, interval: 600 });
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
  return sky;
}

async function startMedSky() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'torden-oppsett-'));
  const sky = falskSky();
  const cloud = createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: ISS }, fetchImpl: sky.fetch, log: () => {}, hjerteslagMs: 0 });
  const app = lagApp({ dataDir: ':memory:', env: { TORDEN_DATA: 'falsk' }, log: () => {}, cloud });
  app.koble({ skjoldLogin: lagSkjoldLogin({ store: app.store, cloud, startØkt: app.startØkt, erTunnel: app.erTunnel, fetchImpl: sky.fetch }) });
  const server = app.server();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const k = async (metode, sti, kropp, hoder = {}) => {
    const r = await fetch(base + sti, { method: metode, redirect: 'manual', headers: { 'content-type': 'application/json', ...hoder }, body: kropp === undefined ? undefined : JSON.stringify(kropp) });
    const tekst = await r.text();
    let data; try { data = JSON.parse(tekst) } catch (e) { data = tekst }
    return { status: r.status, data, tekst, hoder: r.headers };
  };
  return { app, cloud, sky, base, k, stopp: () => new Promise(r => { cloud.stop(); server.close(r); app.stopp(); fs.rmSync(dir, { recursive: true, force: true }) }) };
}

test('«Sett opp med Skjold»: kode, godkjenning, innlogging og administrator', async () => {
  const s = await startMedSky();
  try {
    const { k } = s;
    let o = (await k('GET', '/api/oppstart')).data;
    assert.equal(o.oppsett, true);
    assert.equal(o.skjold, false);
    assert.equal(o.skjoldOppsett, true, 'en ny server uten nøkkel kan settes opp med Skjold');
    assert.equal((await k('GET', '/api/oppsett/skjold')).data.tilstand, 'ingen');

    const start = await k('POST', '/api/oppsett/skjold', {});
    assert.equal(start.status, 200);
    assert.equal(start.data.tilstand, 'pending');
    assert.match(start.data.kode, /^TORD-\d+$/);
    assert.equal(start.data.lenkeMedKode, ISS + '/koble?kode=' + start.data.kode);
    assert.ok(!start.tekst.includes(ENHETSKODE), 'device_code skal aldri ut');
    // Et nytt trykk gir samme kode så lenge den gjelder (ikke en ny hos Skjold Cloud).
    assert.equal((await k('POST', '/api/oppsett/skjold', {})).data.kode, start.data.kode);
    assert.equal(s.sky.starter, 1);
    // Endringer krever JSON fra samme opprinnelse, og oppsettet gjøres ikke over Skjold-adressen.
    assert.equal((await k('POST', '/api/oppsett/skjold', {}, { origin: 'https://ondsinnet.eksempel.no' })).status, 403);
    assert.equal((await k('POST', '/api/oppsett/skjold', {}, { 'cf-ray': 'x' })).status, 403);
    // Administratorrutene krever fortsatt innlogging.
    assert.equal((await k('POST', '/api/cloud/kode', {})).status, 401);

    s.sky.godkjent = true;
    await s.cloud.pollCode();
    const koblet = await k('GET', '/api/oppsett/skjold');
    assert.deepEqual(koblet.data, { tilstand: 'koblet', klar: true });
    assert.ok(!koblet.tekst.includes(HEMMELIG));
    o = (await k('GET', '/api/oppstart')).data;
    assert.equal(o.skjold, true);
    assert.equal(o.skjoldOppsett, false);
    assert.equal((await k('POST', '/api/oppsett/skjold', {})).status, 409, 'koblet: ingen ny kode uten innlogging');

    // «Logg inn med Skjold»: den første som logger inn, blir administrator.
    const st = await k('GET', '/api/auth/skjold/start?til=%2F');
    assert.equal(st.status, 302);
    const til = new URL(st.hoder.get('location'));
    assert.equal(til.origin + til.pathname, ISS + '/oauth/authorize');
    const flyt = st.hoder.get('set-cookie').split(';')[0];
    const cb = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + encodeURIComponent(til.searchParams.get('state')), undefined, { cookie: flyt });
    assert.equal(cb.status, 200);
    const økt = cb.hoder.get('set-cookie').split(';')[0];
    const meg = (await k('GET', '/api/meg', undefined, { cookie: økt })).data.bruker;
    assert.equal(meg.rolle, 'admin');
    assert.equal(meg.skjold, true);

    // Nå finnes en bruker: oppsettsrutene er stengt.
    assert.equal((await k('GET', '/api/oppsett/skjold')).status, 409);
    assert.equal((await k('POST', '/api/oppsett/skjold', {})).status, 409);
    assert.equal((await k('DELETE', '/api/oppsett/skjold', {})).status, 409);
    assert.equal((await k('GET', '/api/oppstart')).data.skjoldOppsett, false);
  } finally { await s.stopp() }
});

test('«Sett opp med Skjold» stenges når en bruker lages med passord, og antall koder er begrenset', async () => {
  const s = await startMedSky();
  try {
    const { k } = s;
    // Fem nye koder er lov (avbrutt mellom hver), den sjette blir avvist.
    for (let i = 0; i < 5; i++) {
      assert.equal((await k('POST', '/api/oppsett/skjold', {})).status, 200);
      assert.equal((await k('DELETE', '/api/oppsett/skjold', {})).data.tilstand, 'ingen');
    }
    assert.equal((await k('POST', '/api/oppsett/skjold', {})).status, 429);
    assert.equal(s.sky.starter, 5);

    assert.equal((await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' })).status, 200);
    assert.equal((await k('GET', '/api/oppsett/skjold')).status, 409);
    assert.equal((await k('POST', '/api/oppsett/skjold', {})).status, 409);
    assert.equal((await k('GET', '/api/oppstart')).data.skjoldOppsett, false);
  } finally { await s.stopp() }
});

test('uten Skjold Cloud i installasjonen er «Sett opp med Skjold» av', async () => {
  const app = lagApp({ dataDir: ':memory:', env: { TORDEN_DATA: 'falsk' }, log: () => {} });
  const server = app.server();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await (await fetch(base + '/api/oppstart')).json()).skjoldOppsett, false);
    assert.equal((await fetch(base + '/api/oppsett/skjold', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 503);
  } finally { await new Promise(r => { server.close(r); app.stopp() }) }
});

test('Appinnlogging gjenbruker Sky-økten og bytter én kode med PKCE', async () => {
  const { createHash, randomBytes } = require('node:crypto');
  const s = await startMedSky();
  try {
    const { k } = s;
    await k('POST', '/api/oppsett/skjold', {});
    s.sky.godkjent = true;
    await s.cloud.pollCode();
    assert.equal((await k('GET', '/api/oppstart')).data.skjoldApp, true);
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(32).toString('base64url');
    const cc = createHash('sha256').update(verifier).digest('base64url');
    const q = new URLSearchParams({ client: 'torden', redirect: 'skjoldtorden://auth', state, cc, cc_method: 'S256', platform: 'android' });
    const fremmed = new URLSearchParams(q); fremmed.set('redirect', 'ond://auth');
    assert.equal((await k('GET', '/api/auth/skjold/start?' + fremmed)).status, 400);
    const feilPKCE = new URLSearchParams(q); feilPKCE.set('cc_method', 'plain');
    assert.equal((await k('GET', '/api/auth/skjold/start?' + feilPKCE)).status, 400);

    const start = await k('GET', '/api/auth/skjold/start?' + q);
    const til = new URL(start.hoder.get('location'));
    assert.equal(til.searchParams.get('prompt'), 'none');
    assert.notEqual(til.searchParams.get('state'), state, 'Cloud- og app-state er forskjellige');
    const flyt = start.hoder.get('set-cookie').split(';')[0];
    const fallback = await k('GET', '/api/auth/skjold/callback?error=login_required&state=' + til.searchParams.get('state'), undefined, { cookie: flyt });
    assert.equal(fallback.status, 302);
    const neste = new URL(fallback.hoder.get('location'), s.base);
    assert.equal(neste.searchParams.get('state'), state);
    assert.equal(neste.searchParams.get('cc'), cc);
    assert.equal(neste.searchParams.get('platform'), 'android');
    const interaktiv = await k('GET', neste.pathname + neste.search);
    const auth = new URL(interaktiv.hoder.get('location'));
    assert.equal(auth.searchParams.get('prompt'), null, 'ikke gjenta stille innlogging');
    const binding = interaktiv.hoder.get('set-cookie').split(';')[0];
    const cb = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + auth.searchParams.get('state'), undefined, { cookie: binding });
    assert.equal(cb.status, 200);
    assert.equal(cb.hoder.get('set-cookie'), null, 'ingen Torden-økt i nettleseren');
    const lenke = /href="(skjoldtorden:\/\/auth\?[^"]+)"/.exec(cb.tekst)[1].replaceAll('&amp;', '&');
    const retur = new URL(lenke);
    assert.equal(retur.searchParams.get('state'), state);
    const code = retur.searchParams.get('code');
    assert.ok(code);
    const sti = '/api/auth/skjold/app-token';
    assert.equal((await k('POST', sti, { code, code_verifier: verifier }, { origin: 'https://ond.eksempel.no' })).status, 403);
    assert.equal((await k('POST', sti, { code, code_verifier: randomBytes(32).toString('base64url') })).status, 400);
    const riktig = await k('POST', sti, { code, code_verifier: verifier });
    assert.equal(riktig.status, 200);
    assert.equal(riktig.data.ok, true);
    const okt = riktig.hoder.get('set-cookie').split(';')[0];
    assert.equal((await k('GET', '/api/meg', undefined, { cookie: okt })).data.bruker.rolle, 'admin');
    assert.equal((await k('POST', sti, { code, code_verifier: verifier })).status, 400, 'koden kan ikke brukes på nytt');
    // Apple får en direkte systemretur når den eksisterende Cloud-økten virker.
    q.delete('platform');
    const appleStart = await k('GET', '/api/auth/skjold/start?' + q);
    const appleAuth = new URL(appleStart.hoder.get('location'));
    const appleCookie = appleStart.hoder.get('set-cookie').split(';')[0];
    const appleCb = await k('GET', '/api/auth/skjold/callback?code=abc&state=' + appleAuth.searchParams.get('state'), undefined, { cookie: appleCookie });
    assert.equal(appleCb.status, 302);
    const appleRetur = new URL(appleCb.hoder.get('location'));
    assert.equal(appleRetur.protocol, 'skjoldtorden:');
    assert.equal(appleRetur.searchParams.get('state'), state);
    assert.ok(appleRetur.searchParams.get('code'));

  } finally { await s.stopp() }
});
