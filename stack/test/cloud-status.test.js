// Stack og statussiden i Skjold Cloud: hjerteslaget med helse, oppdatering og oidc, kommandoene fra svaret,
// varslene (ikke i reserve-modus), helsesjekkens kritiske funn til Cloud og felles utlogging av Skjold-øktene.
// Bruker en falsk Skjold Cloud (lokal http-server). Kjør med: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCloud } = require('../cloud');
const { createLogin } = require('../skjold-login');
const { createHelse } = require('../helse');
const CS = require('../skjold-cloud-status');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'stack-status-'));
const BASIC = 'Basic ' + Buffer.from('srv_abc:hemmelig').toString('base64');

// Falsk Skjold Cloud. putSvar: {status, body} for hjerteslaget (standard 200 med kommandoer).
async function falskCloud({ putSvar } = {}) {
  const kall = [];
  const srv = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => raw += d);
    req.on('end', () => {
      const k = { method: req.method, url: req.url, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null };
      kall.push(k);
      let r = { status: 200, body: { ok: true } };
      if (req.method === 'PUT') r = typeof putSvar === 'function' ? putSvar(k, kall) : { status: 200, body: { ok: true, server_id: 'srv_abc', kommandoer: [{ id: 'kmd_1', type: 'oppdater', versjon: '9.0.0' }] } };
      if (req.url.endsWith('/varsel')) r = { status: 202, body: { ok: true } };
      res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(r.body));
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + srv.address().port, kall, close: () => new Promise(r => srv.close(r)) };
}
// Stack som allerede er koblet (cloud.json fra før).
function koblet(dir, url, valg = {}) {
  fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ instance_id: 'a'.repeat(32), pairing: { server_id: 'srv_abc', server_secret: 'hemmelig',
    oidc: { issuer: 'https://hjem.eksempel.no', client_id: 'skjold_x', client_secret: 'skh_x' }, remote: { enabled: true, url: 'https://stack.eksempel.no', hostname: 'stack.eksempel.no' },
    tunnel_token: 't', cloud_url: url, paired_at: 1 } }));
  return createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: url }, log: () => {}, version: '1.2.3', port: 7575, localHost: () => '192.168.1.20', hjerteslagMs: 0, ...valg });
}

test('hjerteslaget har helse, oppdatering og oidc, og kommandoene i svaret sendes videre', async t => {
  const fc = await falskCloud(); t.after(fc.close);
  const cloud = koblet(tmp(), fc.url); t.after(() => cloud.stop());
  const fått = [];
  cloud.koble({ kommandoer: l => fått.push(...l), felt: async ({ offentlig, lokal }) => ({ helse: { disk: CS.diskHelse([{ navn: 'data', sti: os.tmpdir() }]) },
    oppdatering: { kan_oppdatere: false, kan_rulle_tilbake: false }, oidc: CS.oidcFelt({ offentlig, lokal }) }) });
  assert.deepEqual(await cloud.report(), { ok: true, status: 200 });
  const put = fc.kall.find(k => k.method === 'PUT');
  assert.equal(put.auth, BASIC);
  assert.equal(put.body.version, '1.2.3');
  assert.equal(put.body.helse.disk[0].navn, 'data');
  assert.ok(put.body.helse.disk[0].total > 0 && put.body.helse.disk[0].brukt >= 0);
  assert.deepEqual(put.body.oppdatering, { kan_oppdatere: false, kan_rulle_tilbake: false });
  assert.equal(put.body.oidc.backchannel_logout_uri, 'https://stack.eksempel.no/api/auth/skjold/backchannel-logout');
  assert.equal(put.body.oidc.initiate_login_uri, 'https://stack.eksempel.no/api/auth/skjold/start');
  assert.deepEqual(fått, [{ id: 'kmd_1', type: 'oppdater', versjon: '9.0.0' }]);
});

test('400 på statusfeltene stopper ikke hjerteslaget: sendes på nytt uten dem', async t => {
  const fc = await falskCloud({ putSvar: k => (k.body.helse ? { status: 400, body: { error: 'invalid_request', error_description: 'ugyldig helse' } } : { status: 200, body: { ok: true, kommandoer: [] } }) });
  t.after(fc.close);
  const logg = [];
  const cloud = koblet(tmp(), fc.url, { log: m => logg.push(m) }); t.after(() => cloud.stop());
  cloud.koble({ felt: async () => ({ helse: { disk: [{ navn: 'x', brukt: -1, total: 0 }] } }) });
  assert.equal((await cloud.report()).ok, true);
  const puts = fc.kall.filter(k => k.method === 'PUT');
  assert.equal(puts.length, 2);
  assert.equal(puts[1].body.helse, undefined);
  assert.ok(logg.some(m => /avviste statusfeltene/.test(m)));
});

test('varsel og kommandosvar går til Skjold Cloud med Basic; reserve-modus sender ikke varsler', async t => {
  const fc = await falskCloud(); t.after(fc.close);
  const cloud = koblet(tmp(), fc.url); t.after(() => cloud.stop());
  assert.equal((await cloud.varsel({ nivå: 'kritisk', tittel: 'Disken er nesten full', tekst: '/mnt: 97 %', lenke: cloud.lenke('/') })).status, 202);
  const v = fc.kall.find(k => k.url === '/api/cloud/servers/srv_abc/varsel');
  assert.equal(v.auth, BASIC);
  assert.deepEqual(v.body, { nivå: 'kritisk', tittel: 'Disken er nesten full', tekst: '/mnt: 97 %', lenke: 'https://stack.eksempel.no/' });
  await cloud.meldKommando('kmd_1', 'feil', { melding: 'Stack oppdateres med Docker.' });
  assert.deepEqual(fc.kall.at(-1).body, { status: 'feil', melding: 'Stack oppdateres med Docker.' });
  assert.equal(fc.kall.at(-1).url, '/api/cloud/servers/srv_abc/kommando/kmd_1');
  const reserve = koblet(tmp(), fc.url, { reserve: true, sted: 'hytta' }); t.after(() => reserve.stop());
  const før = fc.kall.length;
  assert.equal((await reserve.varsel({ tittel: 'Hei' })).status, 0);
  assert.equal(fc.kall.length, før);
});

test('helsesjekken sender nye kritiske funn til Skjold Cloud én gang per døgn, og gir diskene til hjerteslaget', async () => {
  const sendt = [];
  const h = createHelse({ dataDir: tmp(), log: () => {}, env: {}, målinger: {
    disker: () => [{ navn: '/mnt/data', størrelse: 1000, ledig: 20 }], docker: { finnes: () => false }, minne: () => null } ,
    skyVarsel: async liste => { sendt.push(...liste); return true } });
  await h.kjør('rask');
  await h.kjør('rask');
  assert.equal(sendt.length, 1);
  assert.equal(sendt[0].id, 'disk:/mnt/data');
  assert.equal(sendt[0].nivå, 'kritisk');
  assert.deepEqual(h.disker(), [{ navn: '/mnt/data', brukt: 980, total: 1000 }]);
});

test('felles utlogging: Skjold-økten (sid) avsluttes, og alle øktene for kontoen med bare sub', async () => {
  const cloud = { oidc: () => ({ issuer: 'https://hjem.eksempel.no', client_id: 'skjold_x', client_secret: 'skh_x' }), publicUrl: () => 'https://stack.eksempel.no',
    serverId: () => 'srv_a', members: async () => [{ sub: 'sub_eier' }] };
  const idt = sid => 'h.' + Buffer.from(JSON.stringify({ sid, sub: 'sub_eier' })).toString('base64url') + '.s';
  let neste = 'sid-1';
  const fetchImpl = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/oauth/token') ? { access_token: 'at', id_token: idt(neste) } : { sub: 'sub_eier', email: 'eier@eksempel.no' }) });
  const login = createLogin({ dataDir: tmp(), cloud, fetchImpl });
  const call = (p, headers = {}) => { const out = { code: 0, h: {} }; const res = { writeHead(c, h) { out.code = c; out.h = h || {}; return res }, end() { return res } };
    return login({ method: 'GET', headers, url: p }, res, new URL(p, 'http://x')).then(done => ({ done, ...out })) };
  const tunnel = (x = {}) => ({ 'cf-connecting-ip': '1.2.3.4', ...x });
  async function loggInn(sid) {
    neste = sid;
    const s = await call('/api/auth/skjold/start?til=/', tunnel());
    const state = new URL(s.h.Location).searchParams.get('state');
    const cb = await call('/api/auth/skjold/callback?code=c&state=' + state, tunnel({ cookie: s.h['Set-Cookie'].split(';')[0] }));
    return cb.h['Set-Cookie'][0].split(';')[0];
  }
  const a = await loggInn('sid-1'), b = await loggInn('sid-2');
  assert.equal(login.session({ headers: { cookie: a } }).osid, 'sid-1');
  assert.equal(login.avslutt({ sid: 'sid-1', sub: 'sub_eier' }), 1);
  assert.equal(login.session({ headers: { cookie: a } }), null);
  assert.equal(login.session({ headers: { cookie: b } }).sub, 'sub_eier');
  assert.equal(login.avslutt({ sid: 'sid-2', sub: 'en-annen' }), 0, 'sid må høre til samme konto');
  assert.equal(login.avslutt({ sub: 'sub_eier' }), 1);
  assert.equal(login.session({ headers: { cookie: b } }), null);
  // Ny innlogging etterpå virker.
  const c = await loggInn('sid-3');
  assert.equal(login.session({ headers: { cookie: c } }).osid, 'sid-3');
});

test('«Åpne» fra Skjold Cloud: prompt=none først, og vanlig innlogging når Cloud svarer login_required', async () => {
  const cloud = { oidc: () => ({ issuer: 'https://hjem.eksempel.no', client_id: 'skjold_x', client_secret: 'skh_x' }), publicUrl: () => 'https://stack.eksempel.no', serverId: () => 'srv_a', members: async () => [] };
  const login = createLogin({ dataDir: tmp(), cloud });
  const call = (p, headers = {}) => { const out = { code: 0, h: {} }; const res = { writeHead(c, h) { out.code = c; out.h = h || {}; return res }, end() { return res } };
    return login({ method: 'GET', headers, url: p }, res, new URL(p, 'http://x')).then(() => out) };
  const tunnel = (x = {}) => ({ 'cf-connecting-ip': '1.2.3.4', ...x });
  const s = await call('/api/auth/skjold/start?iss=' + encodeURIComponent('https://hjem.eksempel.no') + '&target_link_uri=' + encodeURIComponent('https://stack.eksempel.no/oversikt'), tunnel());
  const q = new URL(s.h.Location).searchParams;
  assert.equal(q.get('prompt'), 'none');
  const cb = await call('/api/auth/skjold/callback?error=login_required&state=' + q.get('state'), tunnel({ cookie: s.h['Set-Cookie'].split(';')[0] }));
  assert.equal(cb.code, 302);
  assert.equal(cb.h.Location, '/api/auth/skjold/start?passkey=1&til=%2Foversikt');
  const vanlig = await call('/api/auth/skjold/start?til=/', tunnel());
  assert.equal(new URL(vanlig.h.Location).searchParams.get('prompt'), null);
  const feilIss = await call('/api/auth/skjold/start?iss=https://ond.eksempel.no', tunnel());
  assert.equal(new URL(feilIss.h.Location).searchParams.get('prompt'), null);
});
