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
import { autoDelay } from '../src/cloud.js';

// Automatisk kobling med SKJOLD_CLOUD_KEY mot en falsk Skjold Cloud på localhost.
const wait = ms => new Promise(r => setTimeout(r, ms));
const KEY = 'skk_test_nokkel_1234', KEY2 = 'skk_ny_nokkel_5678', BAD = 'skk_ugyldig_0000';
const SECRET = 'auto-server-secret', TUNNEL = 'auto-tunnel-token';

let fake, fakeUrl;
const calls = [];
const st = { queue: [], reports: 0 };
const ok = id => ({ code: 200, body: {
  server_id: id, server_secret: SECRET, oidc: null,
  account: { sub: 'u1', email: 'eier@eksempel.no', name: 'Eier', picture: '' },
  remote: { enabled: true, hostname: 'skriv-hjem.skjold-lab.com', url: 'https://skriv-hjem.skjold-lab.com', tunnel_id: 't1', tunnel_token: TUNNEL }
} });
before(async () => {
  fake = Fastify();
  fake.post('/api/cloud/pair/auto', async (req, reply) => {
    calls.push({ auth: req.headers.authorization || '', body: req.body });
    if (req.headers.authorization === 'Bearer ' + BAD) return reply.code(401).send({ error: 'invalid_client' });
    const next = st.queue.shift() || ok('srv_auto');
    return reply.code(next.code).send(next.body);
  });
  fake.put('/api/cloud/servers/:id', async () => { st.reports++; return { ok: true } });
  fake.delete('/api/cloud/servers/:id', async (req, reply) => reply.code(204).send());
  await fake.listen({ port: 0, host: '127.0.0.1' });
  fakeUrl = 'http://127.0.0.1:' + fake.server.address().port;
});
after(async () => { await fake.close() });

const spawns = [];
function fakeSpawn(bin, args, opts) {
  const ch = new EventEmitter();
  ch.stdout = new EventEmitter(); ch.stderr = new EventEmitter();
  ch.kill = () => { ch.killed = true; setImmediate(() => ch.emit('exit', null)) };
  spawns.push({ bin, args, env: opts.env, ch });
  return ch;
}

// Bygger serveren som ved oppstart (onReady kjører den automatiske koblingen).
async function boot(env = {}, dir = mkdtempSync(join(tmpdir(), 'kobling-auto-'))) {
  const cfg = loadConfig({ KOBLING_DATA: dir, KOBLING_ADMIN_EMAIL: 'admin@test.no', KOBLING_ADMIN_PASSWORD: 'hemmelig', SMTP_HOST: '', SKJOLD_CLOUD_URL: fakeUrl, KOBLING_PUBLIC_URL: '', SKJOLD_CLOUD_KEY: '', ...env });
  const app = await buildApp(cfg, { background: false, cloudOpts: { spawnImpl: fakeSpawn, bin: '/usr/local/bin/cloudflared', autoBaseMs: 20, start: true } });
  await app.ready();
  const tok = (await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin@test.no', password: 'hemmelig' } })).json().token;
  const call = (method, url, payload) => app.inject({ method, url, payload, headers: { authorization: 'Bearer ' + tok, host: '192.168.1.20:8080' } });
  const state = async () => (await call('GET', '/api/admin/cloud')).json();
  const until = async fn => { let s; for (let i = 0; i < 150; i++) { s = await state(); if (fn(s)) return s; await wait(20) } return s };
  return { app, dir, call, state, until };
}

test('ventetiden øker fra 30 s og stopper på 30 min', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(n => autoDelay(n)), [30000, 60000, 120000, 240000, 1800000]);
});

test('ved oppstart: kobler til med nøkkelen, lagrer og starter tunnelen', async () => {
  calls.length = 0;
  const b = await boot({ SKJOLD_CLOUD_KEY: KEY });
  try {
    const s = await b.until(x => x.connected);
    assert.equal(s.connected, true);
    assert.equal(s.autoPaired, true, 'fanen skal vise «Koblet automatisk»');
    assert.equal(s.auto.status, 'done');
    assert.equal(s.auto.source, 'env');
    assert.equal(s.auto.keyHint, 'skk_••••1234');
    assert.equal(s.account.email, 'eier@eksempel.no');
    assert.equal(s.remote.url, 'https://skriv-hjem.skjold-lab.com');
    // Kallet følger avtalen
    assert.equal(calls.length, 1);
    const { auth, body } = calls[0];
    assert.equal(auth, 'Bearer ' + KEY);
    assert.equal(body.kind, 'skjold-skriv');
    assert.equal(body.port, 8080);
    assert.equal(body.upstream, '127.0.0.1');
    // Tilbakekall for «Logg inn med Skjold» på hver lokale adresse
    assert.deepEqual(body.redirect_uris, body.urls.local.map(u => u + '/api/auth/skjold/callback'));
    assert.equal(body.urls.remote, '');
    assert.ok(Array.isArray(body.urls.local));
    assert.match(body.instance_id, /^[A-Za-z0-9]{32}$/);
    assert.equal(getSetting(b.app.db, 'cloudAuto', {}).instanceId, body.instance_id);
    // Lagret som ved kodekobling
    const saved = getSetting(b.app.db, 'cloud', {});
    assert.equal(saved.serverId, 'srv_auto');
    assert.equal(saved.serverSecret, SECRET);
    assert.equal(saved.tunnelToken, TUNNEL);
    assert.equal(saved.auto, true);
    // Tunnelen: tokenet i miljøet, ikke som argument
    const sp = spawns.at(-1);
    assert.equal(sp.env.TUNNEL_TOKEN, TUNNEL);
    assert.deepEqual(sp.args, ['tunnel', '--no-autoupdate', 'run']);
    // Delingslenkene bruker Skjold-adressen
    const docId = (await b.call('POST', '/api/docs', { doc: { title: 'Auto', blocks: [] } })).json().id;
    assert.deepEqual((await b.call('GET', `/api/docs/${docId}/people`)).json().link, { url: 'https://skriv-hjem.skjold-lab.com', ext: true, via: 'skjold' });
    // Hemmelighetene går aldri til klienten
    const raw = JSON.stringify(s) + JSON.stringify((await b.call('GET', '/api/admin/settings')).json());
    for (const x of [KEY, SECRET, TUNNEL]) assert.ok(!raw.includes(x), x + ' skal ikke ut av serveren');
    // Nøkkelen kommer fra miljøet og kan ikke byttes i fanen
    assert.equal((await b.call('POST', '/api/admin/cloud/key', { key: KEY2 })).statusCode, 409);

    // Omstart: allerede koblet, så ingen ny kobling, men navn og adresser meldes
    await b.app.close();
    const reports = st.reports;
    const c = await boot({ SKJOLD_CLOUD_KEY: KEY }, b.dir);
    try {
      await wait(80);
      assert.equal(calls.length, 1, 'skal ikke koble på nytt når den allerede er koblet');
      assert.equal(st.reports, reports + 1);
      const s2 = await c.state();
      assert.equal(s2.autoPaired, true);
      assert.equal(s2.auto.status, 'done');
      assert.equal(spawns.at(-1).env.TUNNEL_TOKEN, TUNNEL, 'tunnelen startes igjen');
      // Koble fra og start på nytt: kobler igjen med samme instance_id
      await c.call('DELETE', '/api/admin/cloud');
      assert.equal((await c.state()).connected, false);
      assert.equal(calls.length, 1, 'kobler ikke straks igjen etter «Koble fra»');
    } finally { await c.app.close() }
    const d = await boot({ SKJOLD_CLOUD_KEY: KEY }, b.dir);
    try {
      await d.until(x => x.connected);
      assert.equal(calls.length, 2);
      assert.equal(calls[1].body.instance_id, calls[0].body.instance_id, 'samme instance_id ved ny kobling');
    } finally { await d.app.close() }
  } finally { await b.app.close().catch(() => {}); rmSync(b.dir, { recursive: true, force: true }) }
});

test('401: ugyldig nøkkel, ingen nye forsøk før nøkkelen er byttet', async () => {
  calls.length = 0;
  const b = await boot({ SKJOLD_CLOUD_KEY: BAD });
  try {
    const s = await b.until(x => x.auto.status !== 'connecting' && x.auto.status !== 'off');
    assert.equal(s.auto.status, 'invalid');
    assert.match(s.auto.error, /avviste nøkkelen/);
    assert.equal(s.connected, false);
    assert.ok(s.log.some(l => /avviste nøkkelen/.test(l.txt)));
    assert.ok(!JSON.stringify(s).includes(BAD));
    await wait(100);
    assert.equal(calls.length, 1);
    await b.app.close();
    // Omstart med samme nøkkel: prøver ikke igjen
    const c = await boot({ SKJOLD_CLOUD_KEY: BAD }, b.dir);
    try {
      await wait(80);
      assert.equal(calls.length, 1);
      assert.equal((await c.state()).auto.status, 'invalid');
    } finally { await c.app.close() }
    // Ny nøkkel: kobler til
    const d = await boot({ SKJOLD_CLOUD_KEY: KEY2 }, b.dir);
    try {
      const s3 = await d.until(x => x.connected);
      assert.equal(s3.autoPaired, true);
      assert.equal(calls.length, 2);
      assert.equal(calls[1].auth, 'Bearer ' + KEY2);
    } finally { await d.app.close() }
  } finally { await b.app.close().catch(() => {}); rmSync(b.dir, { recursive: true, force: true }) }
});

test('429 og 5xx: prøver igjen med økende ventetid', async () => {
  calls.length = 0;
  st.queue = [{ code: 429, body: { error: 'slow_down' } }, { code: 503, body: { error: 'unavailable' } }, ok('srv_retry')];
  const b = await boot({ SKJOLD_CLOUD_KEY: KEY });
  try {
    const s = await b.until(x => x.connected);
    assert.equal(s.connected, true);
    assert.equal(calls.length, 3);
    assert.equal(getSetting(b.app.db, 'cloud', {}).serverId, 'srv_retry');
    assert.ok(s.log.some(l => /for mange forsøk.*Prøver igjen om/.test(l.txt)));
    assert.ok(s.log.some(l => /HTTP 503/.test(l.txt)));
  } finally { st.queue = []; await b.app.close(); rmSync(b.dir, { recursive: true, force: true }) }
});

test('nøkkelen i fanen: lagres maskert, kobler til straks og kan fjernes', async () => {
  calls.length = 0;
  const b = await boot();
  try {
    let s = await b.state();
    assert.deepEqual({ status: s.auto.status, keySet: s.auto.keySet, envKey: s.auto.envKey }, { status: 'off', keySet: false, envKey: false });
    assert.equal(calls.length, 0, 'uten nøkkel kobles det ikke');
    // Ugyldig format
    assert.equal((await b.call('POST', '/api/admin/cloud/key', { key: 'feil nøkkel' })).statusCode, 400);
    // Avvist nøkkel: lagres, men ikke prøvd igjen før den er byttet
    s = (await b.call('POST', '/api/admin/cloud/key', { key: BAD })).json();
    assert.equal(s.auto.status, 'invalid');
    s = (await b.call('POST', '/api/admin/cloud/key', { key: BAD })).json();
    assert.equal(s.auto.status, 'invalid');
    assert.equal(calls.length, 1);
    // Gyldig nøkkel
    s = (await b.call('POST', '/api/admin/cloud/key', { key: KEY })).json();
    assert.equal(s.connected, true);
    assert.equal(s.autoPaired, true);
    assert.equal(s.auto.source, 'settings');
    assert.equal(s.auto.keyHint, 'skk_••••1234');
    assert.ok(!JSON.stringify(s).includes(KEY));
    assert.equal(getSetting(b.app.db, 'cloudAuto', {}).key, KEY);
    assert.equal(calls.length, 2);
    // Ny nøkkel mens den er koblet: ingen ny kobling
    await b.call('POST', '/api/admin/cloud/key', { key: KEY2 });
    assert.equal(calls.length, 2);
    // Fjern nøkkelen
    s = (await b.call('DELETE', '/api/admin/cloud/key')).json();
    assert.equal(s.auto.keySet, false);
    assert.equal(s.connected, true, 'koblingen står til du kobler fra');
    // Bare for administratorer
    assert.equal((await b.app.inject({ method: 'POST', url: '/api/admin/cloud/key', payload: { key: KEY } })).statusCode, 401);
  } finally { await b.app.close(); rmSync(b.dir, { recursive: true, force: true }) }
});

test('miljøvariabelen vinner over nøkkelen i innstillingene', async () => {
  calls.length = 0;
  const b = await boot();
  const dir = b.dir;
  try {
    // Lagre en avvist nøkkel i innstillingene, så start med en gyldig i miljøet
    await b.call('POST', '/api/admin/cloud/key', { key: BAD });
    await b.app.close();
    const c = await boot({ SKJOLD_CLOUD_KEY: KEY }, dir);
    try {
      const s = await c.until(x => x.connected);
      assert.equal(s.auto.source, 'env');
      assert.equal(calls.at(-1).auth, 'Bearer ' + KEY);
    } finally { await c.app.close() }
  } finally { await b.app.close().catch(() => {}); rmSync(dir, { recursive: true, force: true }) }
});
