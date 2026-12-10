// Tester for statusside, varsler, oppdateringer og felles utlogging mot Skjold Cloud (cloud.js).
// Bruker en falsk Skjold Cloud med falsk updater og falsk OIDC-nøkkel (lokal http-server), og lagring i minnet.
// Kjør med: cd server && npm test
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createSkjoldCloud, memoryStore } from '../skjold.js';
import { lagCloud, lagUtlogging, lagVarsler, oidcAdresser, LOGOUT_EVENT } from '../cloud.js';

const vent = async (fn, ms = 2000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('tidsavbrudd'); await new Promise(r => setTimeout(r, 10)); } };
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const annenNokkel = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;

let server, url, requests, alle, kommandoer, updater;
beforeEach(async () => {
  requests = []; alle = []; kommandoer = [];
  updater = { count: 10, upcount: 12, job: { running: false, ok: null, finished: null, log: '' } };
  server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      const j = (code, x) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
      // Falsk updater-tjeneste
      if (req.url === '/updater/status') return j(200, { current: 'abc1234', ...updater });
      if (req.url === '/updater/update' && req.method === 'POST') {
        setTimeout(() => { updater.count = 12; updater.job = { running: false, ok: true, finished: new Date().toISOString(), log: 'ferdig' }; }, 30);
        updater.job = { running: true }; return j(202, { started: true });
      }
      // Falsk OIDC (nøklene for logout_token)
      if (req.url === '/.well-known/openid-configuration') return j(200, { issuer: url, jwks_uri: url + '/jwks' });
      if (req.url === '/jwks') return j(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'ES256' }] });
      // Falsk Skjold Cloud
      const r = { method: req.method, path: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null };
      requests.push(r); alle.push(r);
      if (r.method === 'PUT' && r.path === '/api/cloud/servers/srv_1') return j(200, { ok: true, server_id: 'srv_1', kommandoer });
      if (r.path === '/api/cloud/servers/srv_1/members') return j(200, { members: [] });
      if (r.method === 'POST' && r.path === '/api/cloud/servers/srv_1/varsel') return j(202, { ok: true, levert: { mottakere: 1 } });
      if (r.method === 'POST' && r.path.startsWith('/api/cloud/servers/srv_1/kommando/')) return j(200, { ok: true });
      j(404, {});
    });
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => new Promise(ok => { server.closeAllConnections?.(); server.close(ok); }));

const PAR = () => ({ server_id: 'srv_1', server_secret: 'hemmelig', oidc: { issuer: url, client_id: 'klient', client_secret: 'x' }, account: { email: 'eier@eksempel.no' },
  remote: { enabled: true, url: 'https://notat.eksempel.no' } });
const log = { log() {}, warn() {}, error() {} };

// Koblet Notat med cloud.js. disk: brukt andel for «filer».
async function oppsett({ koblet = true, disk = 0.5, lagret = {}, slettet = [] } = {}) {
  const store = memoryStore({ skjold_instance_id: 'A'.repeat(32), ...(koblet ? { skjold_pairing: JSON.stringify(PAR()) } : {}), ...lagret });
  let cloud;
  const skjold = createSkjoldCloud({ store, members: { sync: async () => ({}) }, env: { SKJOLD_CLOUD_URL: url }, log, version: '1.0.0',
    pairFields: base => ({ oidc: oidcAdresser(base) }), extra: base => cloud.felt(base), onReply: s => cloud.svar(s) });
  cloud = lagCloud({ skjold, store, versjon: '1.0.0', updaterUrl: url + '/updater', log, ventMs: 10,
    slettOkter: async x => { slettet.push(x); return 1; },
    mapper: [{ navn: 'filer', sti: '/data/files' }, { navn: 'samme disk', sti: '/data' }],
    statfs: async () => ({ bsize: 4096, blocks: 1000, bfree: Math.round(1000 * (1 - disk)) }) });
  await skjold.init();
  if (koblet) await vent(() => requests.some(r => r.method === 'PUT'));
  await new Promise(r => setTimeout(r, 30));
  requests.length = 0;
  return { skjold, cloud, store, slettet };
}
const puts = () => requests.filter(r => r.method === 'PUT');
const varsler = () => requests.filter(r => r.path.endsWith('/varsel'));
const alleVarsler = () => alle.filter(r => r.path.endsWith('/varsel'));   // også fra hjerteslaget ved oppstart

test('hjerteslaget har helse, oppdatering og oidc-adresser', async () => {
  const { skjold, store } = await oppsett({ lagret: { smb_host: '//nas/notat', bk_sist_ok: '2026-12-10T03:00:00.000Z' } });
  assert.equal(await skjold.update(), true);
  const b = puts()[0].body;
  assert.equal(puts()[0].auth, 'Basic ' + Buffer.from('srv_1:hemmelig').toString('base64'));
  assert.deepEqual(b.helse, { disk: [{ navn: 'filer', brukt: 2048000, total: 4096000 }], backup_sist: '2026-12-10T03:00:00.000Z' });
  assert.equal(b.version, '1.0.0.10');
  assert.deepEqual(b.oppdatering, { siste_versjon: '1.0.0.12', kan_oppdatere: true, kan_rulle_tilbake: false });
  assert.deepEqual(b.oidc, {
    backchannel_logout_uri: 'https://notat.eksempel.no/api/auth/skjold/backchannel-logout',
    frontchannel_logout_uri: 'https://notat.eksempel.no/api/auth/skjold/frontchannel-logout',
    post_logout_redirect_uris: ['https://notat.eksempel.no/'],
    initiate_login_uri: 'https://notat.eksempel.no/api/auth/skjold/initiate'
  });
  assert.equal(await store.get('cloud_commits'), '10');
  skjold.stop();
});

test('uten backup satt opp sendes ikke backup_sist', async () => {
  const { skjold } = await oppsett();
  await skjold.update();
  assert.ok(!('backup_sist' in puts()[0].body.helse));
  skjold.stop();
});

test('pair/auto melder oidc-adressene', async () => {
  const store = memoryStore();
  const pairs = [];
  const s = createSkjoldCloud({ store, members: { sync: async () => ({}) }, env: { SKJOLD_CLOUD_URL: url, SKJOLD_CLOUD_KEY: 'skk_x' }, log,
    pairFields: base => ({ oidc: oidcAdresser(base) }), fetch: async (u, o) => { pairs.push(JSON.parse(o.body)); return new Response('{}', { status: 400 }); } });
  await s.init();
  assert.match(pairs[0].oidc.backchannel_logout_uri, /^http:\/\/[\d.]+:80\/api\/auth\/skjold\/backchannel-logout$/);
  s.stop();
});

test('kommandoen «oppdater» kjøres én gang og meldes startet og ok', async () => {
  const { skjold, store } = await oppsett();
  kommandoer = [{ id: 'kmd_1', type: 'oppdater', versjon: '1.0.0.12' }];
  await skjold.update();
  await skjold.update();   // samme kommando kommer igjen til den er besvart
  await vent(() => requests.filter(r => r.path === '/api/cloud/servers/srv_1/kommando/kmd_1').length >= 2);
  await new Promise(r => setTimeout(r, 50));
  const meldt = requests.filter(r => r.path === '/api/cloud/servers/srv_1/kommando/kmd_1').map(r => r.body);
  assert.deepEqual(meldt, [{ status: 'startet' }, { status: 'ok', versjon: '1.0.0.12', melding: 'Oppdatert' }]);
  assert.equal(await store.get('cloud_oppdatering'), null, 'ventende oppdatering er ryddet');
  assert.deepEqual(JSON.parse(await store.get('cloud_kommandoer')), ['kmd_1']);
  // Etter omstart: id-en er husket og kjøres ikke på nytt.
  skjold.stop();
  requests.length = 0;
  const ny = await oppsett({ lagret: { cloud_kommandoer: await store.get('cloud_kommandoer') } });
  await ny.skjold.update();
  await new Promise(r => setTimeout(r, 50));
  assert.equal(requests.filter(r => r.path.includes('/kommando/')).length, 0);
  ny.skjold.stop();
});

test('oppdatering som startet Notat på nytt meldes ok etter oppstart', async () => {
  updater.count = 12; updater.job = { running: false, ok: true, finished: new Date(Date.now() + 1000).toISOString() };
  const { skjold, cloud } = await oppsett({ lagret: { cloud_oppdatering: JSON.stringify({ id: 'kmd_9', t: Date.now() - 5000 }) } });
  const res = await cloud.start();
  assert.deepEqual(res, { ok: true, versjon: '1.0.0.12' });
  assert.deepEqual(requests.find(r => r.path.endsWith('/kommando/kmd_9')).body, { status: 'ok', versjon: '1.0.0.12', melding: 'Oppdatert' });
  skjold.stop();
});

test('oppdatering startet fra appen gir varsel når den feiler', async () => {
  updater.job = { running: false, ok: false, finished: new Date(Date.now() + 1000).toISOString(), log: 'npm ci feilet\ngit pull: konflikt' };
  const { skjold, cloud } = await oppsett();
  await cloud.oppdateringStartet();
  await vent(() => varsler().length === 1);
  assert.deepEqual(varsler()[0].body, { nivå: 'advarsel', tittel: 'Oppdateringen av Skjold Notat feilet', tekst: 'git pull: konflikt', lenke: 'https://notat.eksempel.no/' });
  skjold.stop();
});

test('«rull-tilbake» meldes som feil', async () => {
  const { skjold } = await oppsett();
  kommandoer = [{ id: 'kmd_2', type: 'rull-tilbake', versjon: '1.0.0.9' }];
  await skjold.update();
  await vent(() => requests.filter(r => r.path.endsWith('/kommando/kmd_2')).length === 2);
  const [startet, feil] = requests.filter(r => r.path.endsWith('/kommando/kmd_2')).map(r => r.body);
  assert.equal(startet.status, 'startet');
  assert.equal(feil.status, 'feil');
  assert.match(feil.melding, /kan ikke rulle tilbake/);
  skjold.stop();
});

test('disk nesten full gir ett varsel, ikke ett per hjerteslag', async () => {
  const { skjold } = await oppsett({ disk: 0.95 });
  await skjold.update();
  await vent(() => alleVarsler().length === 1);
  await skjold.update();
  await new Promise(r => setTimeout(r, 50));
  assert.equal(alleVarsler().length, 1);
  assert.deepEqual(alleVarsler()[0].body, { nivå: 'advarsel', tittel: 'Disken er nesten full', tekst: 'Skjold Notat (filer): 95 % brukt.', lenke: 'https://notat.eksempel.no/' });
  assert.equal(alleVarsler()[0].auth, 'Basic ' + Buffer.from('srv_1:hemmelig').toString('base64'));
  skjold.stop();
});

test('backup som feilet gir varsel', async () => {
  const { skjold } = await oppsett({ lagret: { smb_host: '//nas/notat', bk_sist_ok: '2026-12-08T03:00:00.000Z', bk_sist_feil: JSON.stringify({ t: '2026-12-09T03:00:00.000Z', feil: 'NT_STATUS_LOGON_FAILURE' }) } });
  await skjold.update();
  await vent(() => alleVarsler().length === 1);
  assert.equal(alleVarsler()[0].body.tittel, 'Sikkerhetskopien feilet');
  assert.match(alleVarsler()[0].body.tekst, /NT_STATUS_LOGON_FAILURE/);
  skjold.stop();
});

test('ny enhet for administrator og mange feilede innlogginger gir varsel', async () => {
  const { skjold, cloud } = await oppsett();
  await cloud.innlogging({ uid: 1, admin: true, ua: 'Safari/18 Mac', epost: 'eier@eksempel.no' });
  await cloud.innlogging({ uid: 1, admin: true, ua: 'Safari/19 Mac', epost: 'eier@eksempel.no' });   // samme enhet, ny versjon
  await cloud.innlogging({ uid: 2, admin: false, ua: 'Firefox Linux', epost: 'venn@eksempel.no' });
  assert.equal(varsler().length, 0, 'første innlogging og vanlige brukere varsles ikke');
  await cloud.innlogging({ uid: 1, admin: true, ua: 'Chrome Android', epost: 'eier@eksempel.no' });
  assert.equal(varsler().length, 1);
  assert.equal(varsler()[0].body.tittel, 'Ny innlogging i Skjold Notat');
  for (let i = 0; i < 12; i++) await cloud.innloggingFeilet();
  assert.equal(varsler().length, 2, 'ett varsel for mange feil');
  assert.equal(varsler()[1].body.tittel, 'Mange mislykkede innlogginger');
  skjold.stop();
});

test('uten kobling sendes ingenting', async () => {
  const { skjold, cloud } = await oppsett({ koblet: false, disk: 0.99 });
  assert.equal(await cloud.varsle({ nokkel: 'x', tittel: 'Test' }), false);
  assert.equal(await skjold.update(), undefined);
  assert.equal(requests.length, 0);
  skjold.stop();
});

test('varsler begrenses per time', async () => {
  const sendt = [];
  const varsle = lagVarsler({ store: memoryStore(), send: async b => { sendt.push(b); return true; }, perTime: 3, log });
  for (let i = 0; i < 6; i++) await varsle({ nokkel: 'n' + i, tittel: 'T' + i });
  assert.equal(sendt.length, 3);
});

// ---------- Felles utlogging ----------
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function lagToken(claims, { hode = {}, nokkel = privateKey } = {}) {
  const h = b64({ alg: 'ES256', typ: 'logout+jwt', kid: 'k1', ...hode }), c = b64(claims);
  const sig = crypto.sign('sha256', Buffer.from(h + '.' + c), { key: nokkel, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${h}.${c}.${sig}`;
}
const gyldig = (x = {}) => ({ iss: url, aud: 'klient', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120, jti: crypto.randomUUID(), sub: 'u1', sid: 'sid-1', events: { [LOGOUT_EVENT]: {} }, ...x });
const post = async (h, body) => {
  const req = new (await import('node:stream')).Readable({ read() {} });
  req.url = '/api/auth/skjold/backchannel-logout'; req.headers = { 'content-type': 'application/x-www-form-urlencoded' };
  req.push(body); req.push(null);
  const res = { code: 0, headers: {}, body: '', writeHead(c, hd) { this.code = c; Object.assign(this.headers, hd); }, end(b = '') { this.body = String(b); } };
  await h(req, res);
  return res;
};

test('logout_token godtas og sletter øktene med samme sid', async () => {
  const slettet = [];
  const { skjold, cloud } = await oppsett({ slettet });
  const res = await post(cloud.routes['POST /api/auth/skjold/backchannel-logout'], 'logout_token=' + lagToken(gyldig()));
  assert.equal(res.code, 200, res.body);
  assert.deepEqual(slettet, [{ sid: 'sid-1', sub: 'u1' }]);
  assert.ok(cloud.publicKeys.includes('POST /api/auth/skjold/backchannel-logout'));
  // Bare sub: alle øktene til brukeren.
  const { sid, ...utenSid } = gyldig();
  assert.equal((await post(cloud.routes['POST /api/auth/skjold/backchannel-logout'], 'logout_token=' + lagToken(utenSid))).code, 200);
  assert.deepEqual(slettet[1], { sid: null, sub: 'u1' });
  skjold.stop();
});

test('logout_token avvises ved feil', async () => {
  const u = lagUtlogging({ oidc: () => ({ issuer: url, client_id: 'klient' }) });
  const avvis = async (token, re) => assert.rejects(u.verifiser(token), re);
  await avvis(lagToken(gyldig(), { nokkel: annenNokkel }), /signatur/);
  await avvis(lagToken(gyldig({ aud: 'en-annen' })), /mottaker/);
  await avvis(lagToken(gyldig({ iss: 'https://falsk.eksempel.no' })), /utsteder/);
  await avvis(lagToken(gyldig({ nonce: 'n' })), /nonce/);
  await avvis(lagToken(gyldig({ events: {} })), /hendelsen/);
  await avvis(lagToken(gyldig({ sid: undefined, sub: undefined })), /sid og sub/);
  await avvis(lagToken(gyldig({ exp: Math.floor(Date.now() / 1000) - 600 })), /utløpt/);
  await avvis(lagToken(gyldig(), { hode: { typ: 'JWT' } }), /type/);
  await avvis(lagToken(gyldig(), { hode: { alg: 'none' } }), /algoritme/);
  await avvis('ikke.et.token', /Ugyldig/);
  // Samme token to ganger (jti) avvises.
  const t = lagToken(gyldig());
  assert.equal((await u.verifiser(t)).sid, 'sid-1');
  await avvis(t, /brukt før/);
  // Uten Skjold-innlogging godtas ingenting.
  await assert.rejects(lagUtlogging({ oidc: () => null }).verifiser(lagToken(gyldig())), /ikke slått på/);
});

test('ugyldig logout_token gir 400 og sletter ingenting', async () => {
  const slettet = [];
  const { skjold, cloud } = await oppsett({ slettet });
  const res = await post(cloud.routes['POST /api/auth/skjold/backchannel-logout'], 'logout_token=' + lagToken(gyldig({ nonce: 'x' })));
  assert.equal(res.code, 400);
  assert.equal(JSON.parse(res.body).error, 'invalid_request');
  assert.deepEqual(slettet, []);
  skjold.stop();
});

test('front-channel sletter økten og kan vises i en ramme fra Cloud', async () => {
  const slettet = [];
  const { skjold, cloud } = await oppsett({ slettet });
  const h = cloud.routes['GET /api/auth/skjold/frontchannel-logout'];
  const kall = async u => { const res = { code: 0, headers: {}, writeHead(c, hd) { this.code = c; Object.assign(this.headers, hd); }, end() {} }; await h({ url: u, headers: {} }, res); return res; };
  const ok = await kall(`/api/auth/skjold/frontchannel-logout?iss=${encodeURIComponent(url)}&sid=sid-7`);
  assert.equal(ok.code, 200);
  assert.equal(ok.headers['Content-Security-Policy'], `frame-ancestors ${url}`);
  assert.deepEqual(slettet, [{ sid: 'sid-7', sub: null }]);
  assert.equal((await kall('/api/auth/skjold/frontchannel-logout?iss=https://falsk.eksempel.no&sid=sid-7')).code, 400);
  assert.equal(slettet.length, 1);
  skjold.stop();
});
