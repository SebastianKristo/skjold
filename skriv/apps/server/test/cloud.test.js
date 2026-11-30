import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import Fastify from 'fastify';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { getSetting } from '../src/db.js';
import { createTunnel } from '../src/cloud.js';

// Skjold Cloud (kobling med kode, Skjold-adressen og tunnel) mot en falsk Skjold Cloud på localhost.
const wait = ms => new Promise(r => setTimeout(r, ms));
const SECRET = 'hemmelig-server-secret', TUNNEL = 'tunnel-token-123';
const basic = 'Basic ' + Buffer.from('srv_1:' + SECRET).toString('base64');

let fake, fakeUrl;
const seen = [];
const st = { polls: [], remoteStatus: 200, deleted: false };
async function startFake() {
  fake = Fastify();
  fake.addHook('onRequest', async req => { seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || '' }) });
  fake.post('/api/cloud/pair/start', async req => {
    st.startBody = req.body;
    return { device_code: 'dev-1', user_code: 'ABCD-EFGH', verification_uri: fakeUrl + '/koble', verification_uri_complete: fakeUrl + '/koble?kode=ABCD-EFGH', expires_in: 600, interval: 3 };
  });
  fake.post('/api/cloud/pair/poll', async (req, reply) => {
    assert.equal(req.body.device_code, 'dev-1');
    const next = st.polls.shift() || { code: 428, body: { error: 'authorization_pending' } };
    return reply.code(next.code).send(next.body);
  });
  const authed = (req, reply) => { if (req.headers.authorization !== basic) { reply.code(401).send({ error: 'invalid_client' }); return false } return true };
  fake.put('/api/cloud/servers/:id/remote', async (req, reply) => {
    if (!authed(req, reply)) return;
    st.remoteBody = req.body;
    if (st.remoteStatus !== 200) return reply.code(st.remoteStatus).send({ error: 'forbidden', error_description: 'Bare administratorer i Skjold Cloud kan slå på fjerntilgang.' });
    if (!req.body.enabled) return { enabled: false };
    return { enabled: true, hostname: 'skriv-' + req.body.name + '.skjold-lab.com', url: 'https://skriv-' + req.body.name + '.skjold-lab.com', tunnel_token: TUNNEL + '-' + req.body.name };
  });
  fake.put('/api/cloud/servers/:id', async (req, reply) => { if (!authed(req, reply)) return; st.reportBody = req.body; return { ok: true } });
  fake.delete('/api/cloud/servers/:id', async (req, reply) => { if (!authed(req, reply)) return; st.deleted = true; return reply.code(204).send() });
  await fake.listen({ port: 0, host: '127.0.0.1' });
  fakeUrl = 'http://127.0.0.1:' + fake.server.address().port;
}

// Falsk spawn: ingen ekte cloudflared i testene.
const spawns = [];
function fakeSpawn(bin, args, opts) {
  const ch = new EventEmitter();
  ch.stdout = new EventEmitter(); ch.stderr = new EventEmitter();
  ch.killed = false;
  ch.kill = () => { ch.killed = true; setImmediate(() => ch.emit('exit', null)) };
  spawns.push({ bin, args, env: opts.env, ch });
  return ch;
}

async function make(env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kobling-cloud-'));
  const cfg = loadConfig({ KOBLING_DATA: dir, KOBLING_ADMIN_EMAIL: 'admin@test.no', KOBLING_ADMIN_PASSWORD: 'hemmelig', SMTP_HOST: '', SKJOLD_CLOUD_URL: fakeUrl, KOBLING_PUBLIC_URL: '', ...env });
  const app = await buildApp(cfg, { background: false, cloudOpts: { spawnImpl: fakeSpawn, bin: '/usr/local/bin/cloudflared', pollMs: 20 } });
  const tok = (await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin@test.no', password: 'hemmelig' } })).json().token;
  const call = (method, url, payload) => app.inject({ method, url, payload, headers: { authorization: 'Bearer ' + tok, host: '192.168.1.20:8080' } });
  const docId = (await call('POST', '/api/docs', { doc: { title: 'Lenketest', blocks: [] } })).json().id;
  const link = async () => (await call('GET', `/api/docs/${docId}/people`)).json().link;
  return { app, dir, call, link, docId };
}

let a;
before(async () => { await startFake(); a = await make() });
after(async () => { await a.app.close(); rmSync(a.dir, { recursive: true, force: true }); await fake.close() });

test('admin-API-ene for Skjold Cloud krever administrator', async () => {
  for (const [method, url] of [['GET', '/api/admin/cloud'], ['GET', '/api/admin/cloud/pair'], ['POST', '/api/admin/cloud/pair'], ['POST', '/api/admin/cloud/remote'], ['DELETE', '/api/admin/cloud']])
    assert.equal((await a.app.inject({ method, url, payload: {} })).statusCode, 401, method + ' ' + url);
});

test('uten Skjold Cloud: DuckDNS brukes i lenker når den er på', async () => {
  await a.call('PUT', '/api/admin/settings', { duck: { on: true, domain: 'mitt-navn', tls: true, links: true } });
  assert.deepEqual(await a.link(), { url: 'https://mitt-navn.duckdns.org:8443', ext: true, via: 'duck' });
  await a.call('PUT', '/api/admin/settings', { duck: { links: false } });
  assert.deepEqual(await a.link(), { url: 'http://192.168.1.20:8080', ext: false, via: 'server' });
  await a.call('PUT', '/api/admin/settings', { duck: { links: true } });
});

test('kobling med kode: start, venter, så godkjent og lagret', async () => {
  st.polls = [{ code: 428, body: { error: 'authorization_pending' } }, { code: 429, body: { error: 'slow_down' } }];
  const r = await a.call('POST', '/api/admin/cloud/pair', { name: 'Skriv hjemme' });
  assert.equal(r.statusCode, 200);
  const p = r.json().pair;
  assert.equal(p.status, 'pending');
  assert.equal(p.userCode, 'ABCD-EFGH');
  assert.equal(p.verificationUriComplete, fakeUrl + '/koble?kode=ABCD-EFGH');
  assert.equal(st.startBody.kind, 'skjold-skriv');
  assert.equal(st.startBody.name, 'Skriv hjemme');
  assert.equal(st.startBody.port, 8080);
  assert.ok(st.startBody.urls.local.includes('http://192.168.1.20:8080'));
  assert.ok(st.startBody.redirect_uris.includes('http://192.168.1.20:8080/api/auth/skjold/callback'));
  assert.ok(st.startBody.redirect_uris.every(u => u.endsWith('/api/auth/skjold/callback')));
  // Venter: status er fortsatt pending, ingenting er lagret
  await wait(80);
  assert.equal((await a.call('GET', '/api/admin/cloud/pair')).json().pair.status, 'pending');
  assert.equal((await a.call('GET', '/api/admin/cloud')).json().connected, false);
  // Brukeren godkjenner og slår på fjerntilgang i Skjold Cloud
  st.polls.push({ code: 200, body: {
    server_id: 'srv_1', server_secret: SECRET, oidc: null,
    account: { sub: 'u1', email: 'eier@eksempel.no', name: 'Eier', picture: '' },
    remote: { enabled: true, hostname: 'skriv-hjemme.skjold-lab.com', url: 'https://skriv-hjemme.skjold-lab.com', tunnel_id: 't1', tunnel_token: TUNNEL }
  } });
  let s;
  for (let i = 0; i < 100; i++) { s = (await a.call('GET', '/api/admin/cloud/pair')).json(); if (s.pair.status !== 'pending') break; await wait(20) }
  assert.equal(s.pair.status, 'done');
  assert.equal(s.connected, true);
  assert.equal(s.account.email, 'eier@eksempel.no');
  assert.deepEqual({ enabled: s.remote.enabled, url: s.remote.url }, { enabled: true, url: 'https://skriv-hjemme.skjold-lab.com' });
  // Lagret i innstillingene, men hemmelighetene sendes ikke til klienten
  const saved = getSetting(a.app.db, 'cloud', {});
  assert.equal(saved.serverId, 'srv_1');
  assert.equal(saved.serverSecret, SECRET);
  assert.equal(saved.tunnelToken, TUNNEL);
  const raw = JSON.stringify(s) + JSON.stringify((await a.call('GET', '/api/admin/settings')).json());
  assert.ok(!raw.includes(SECRET) && !raw.includes(TUNNEL), 'hemmeligheter skal ikke ut av serveren');
  // Ny kobling mens den er koblet gir 409
  assert.equal((await a.call('POST', '/api/admin/cloud/pair', {})).statusCode, 409);
});

test('tunnelen startes med tokenet i miljøet, ikke som argument', async () => {
  const sp = spawns.at(-1);
  assert.ok(sp, 'cloudflared skal være startet');
  assert.equal(sp.bin, '/usr/local/bin/cloudflared');
  assert.deepEqual(sp.args, ['tunnel', '--no-autoupdate', 'run']);
  assert.equal(sp.env.TUNNEL_TOKEN, TUNNEL);
  assert.ok(!sp.args.join(' ').includes(TUNNEL));
});

test('lenkene bruker Skjold-adressen foran DuckDNS', async () => {
  assert.deepEqual(await a.link(), { url: 'https://skriv-hjemme.skjold-lab.com', ext: true, via: 'skjold' });
  const inv = (await a.call('POST', `/api/docs/${a.docId}/invites`, { email: 'lenke@test.no', sendMail: false })).json();
  assert.match(inv.url, /^https:\/\/skriv-hjemme\.skjold-lab\.com\/i\//);
});

test('Skjold-adressen vinner også over KOBLING_PUBLIC_URL', async () => {
  const b = await make({ KOBLING_PUBLIC_URL: 'https://kob.test' });
  try {
    await b.call('PUT', '/api/admin/settings', { duck: { on: true, domain: 'mitt-navn', tls: true, links: true } });
    // KOBLING_PUBLIC_URL går foran DuckDNS
    assert.deepEqual(await b.link(), { url: 'https://kob.test', ext: false, via: 'public' });
    st.polls = [{ code: 200, body: { server_id: 'srv_1', server_secret: SECRET, oidc: null, account: { sub: 'u1', email: 'eier@eksempel.no', name: 'Eier' }, remote: { enabled: true, hostname: 'skriv-b.skjold-lab.com', url: 'https://skriv-b.skjold-lab.com/', tunnel_token: TUNNEL } } }];
    await b.call('POST', '/api/admin/cloud/pair', {});
    for (let i = 0; i < 100 && !(await b.call('GET', '/api/admin/cloud')).json().connected; i++) await wait(20);
    assert.deepEqual(await b.link(), { url: 'https://skriv-b.skjold-lab.com', ext: true, via: 'skjold' });
  } finally { await b.app.close(); rmSync(b.dir, { recursive: true, force: true }) }
});

test('fjerntilgang av og på, med nytt navn og feil fra Skjold Cloud', async () => {
  const before = spawns.length;
  let r = await a.call('POST', '/api/admin/cloud/remote', { enabled: false });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().remote.enabled, false);
  assert.deepEqual(st.remoteBody, { enabled: false });
  assert.equal(seen.at(-1).auth, basic);
  assert.equal(getSetting(a.app.db, 'cloud', {}).tunnelToken, undefined);
  assert.equal(spawns.at(-1).ch.killed, true, 'tunnelen skal stoppes');
  // Uten Skjold-adressen faller lenkene tilbake til DuckDNS
  assert.equal((await a.link()).via, 'duck');

  assert.equal((await a.call('POST', '/api/admin/cloud/remote', { enabled: true, name: 'Ugyldig_Navn' })).statusCode, 400);
  st.remoteStatus = 403;
  r = await a.call('POST', '/api/admin/cloud/remote', { enabled: true, name: 'rapport' });
  assert.equal(r.statusCode, 403);
  assert.match(r.json().error, /Bare administratorer/);
  st.remoteStatus = 503;
  assert.equal((await a.call('POST', '/api/admin/cloud/remote', { enabled: true, name: 'rapport' })).statusCode, 503);
  st.remoteStatus = 200;

  r = await a.call('POST', '/api/admin/cloud/remote', { enabled: true, name: 'rapport' });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(st.remoteBody, { enabled: true, name: 'rapport' });
  assert.equal(r.json().remote.url, 'https://skriv-rapport.skjold-lab.com');
  assert.equal((await a.link()).url, 'https://skriv-rapport.skjold-lab.com');
  assert.equal(spawns.length, before + 1);
  assert.equal(spawns.at(-1).env.TUNNEL_TOKEN, TUNNEL + '-rapport');
});

test('koble fra: sletter i Skjold Cloud, fjerner lagringen og stopper tunnelen', async () => {
  const r = await a.call('DELETE', '/api/admin/cloud');
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().connected, false);
  assert.equal(st.deleted, true);
  assert.deepEqual(getSetting(a.app.db, 'cloud', null), {});
  assert.equal(spawns.at(-1).ch.killed, true);
  assert.equal((await a.link()).via, 'duck');
  assert.equal((await a.call('POST', '/api/admin/cloud/remote', { enabled: true, name: 'x' })).statusCode, 409);
});

test('avvist og utløpt kode', async () => {
  st.polls = [{ code: 400, body: { error: 'access_denied' } }];
  await a.call('POST', '/api/admin/cloud/pair', {});
  let s;
  for (let i = 0; i < 100; i++) { s = (await a.call('GET', '/api/admin/cloud/pair')).json(); if (s.pair.status !== 'pending') break; await wait(20) }
  assert.equal(s.pair.status, 'denied');
  st.polls = [{ code: 400, body: { error: 'expired_token' } }];
  await a.call('POST', '/api/admin/cloud/pair', {});
  for (let i = 0; i < 100; i++) { s = (await a.call('GET', '/api/admin/cloud/pair')).json(); if (s.pair.status !== 'pending') break; await wait(20) }
  assert.equal(s.pair.status, 'expired');
  assert.equal(s.connected, false);
});

test('tunnelen startes på nytt med økende ventetid og stoppes', async () => {
  const list = [];
  const spawnImpl = (bin, args, opts) => { const ch = fakeSpawn(bin, args, opts); list.push(Date.now()); setTimeout(() => ch.emit('exit', 1), 5); return ch };
  const logs = [];
  const t = createTunnel({ spawnImpl, bin: '/x/cloudflared', log: x => logs.push(x.txt) });
  t.start('tok-abc');
  await wait(1200);
  assert.equal(list.length, 2, 'første omstart etter ca. 1 s');
  assert.ok(logs.some(l => /2 s/.test(l)), 'neste ventetid er 2 s');
  assert.ok(!logs.join(' ').includes('tok-abc'));
  t.stop();
  await wait(50);
  assert.equal(t.status().running, false);
  // Mangler binæren: logges, ingen prosess
  const n = spawns.length;
  const u = createTunnel({ spawnImpl: fakeSpawn, bin: () => '', log: x => logs.push(x.txt) });
  u.start('tok');
  assert.equal(spawns.length, n);
  assert.equal(u.status().available, false);
  assert.ok(logs.some(l => /Fant ikke cloudflared/.test(l)));
  u.stop();
});

test('serverName: container-ID gir «Skjold Skriv»', async () => {
  const { serverName } = await import('../src/cloud.js');
  assert.equal(serverName('20d44b8c1f49'), 'Skjold Skriv');
  assert.equal(serverName(''), 'Skjold Skriv');
  assert.equal(serverName('hjemmeserver'), 'hjemmeserver');
});
