// Tester for koblingen til Skjold Cloud. Bruker en falsk Skjold Cloud (lokal http-server),
// lagring i minnet og en falsk cloudflared. Kjør med: cd server && npm test
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { createSkjoldCloud, memoryStore, newInstanceId, pairDelay, tunnelDelay, KIND } from '../skjold.js';

const SVAR = {
  server_id: 'srv_1', server_secret: 'hemmelig-server',
  oidc: { issuer: 'https://hjem.eksempel.no', client_id: 'klient', client_secret: 'hemmelig-oidc' },
  account: { sub: 'u1', email: 'eier@eksempel.no', name: 'Eier', picture: 'https://hjem.eksempel.no/bilde.png' },
  remote: { enabled: true, hostname: 'notat-eier', url: 'https://notat-eier.eksempel.no', tunnel_id: 't1', tunnel_token: 'hemmelig-tunnel' }
};

let cloud, url, requests, handler;
beforeEach(async () => {
  requests = []; handler = null;
  cloud = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      const r = { method: req.method, path: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null };
      requests.push(r);
      const [code, json] = handler ? handler(r) : [404, {}];
      res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json));
    });
  });
  await new Promise(ok => cloud.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${cloud.address().port}`;
});
afterEach(() => new Promise(ok => cloud.close(ok)));

// Svarer som en vanlig Skjold Cloud: kobling, oppdatering og medlemmer.
const normal = (pair = () => [200, SVAR]) => r => {
  if (r.path === '/api/cloud/pair/auto') return pair(r);
  if (r.method === 'PUT' && r.path === '/api/cloud/servers/srv_1') return [200, { ok: true }];
  if (r.path === '/api/cloud/servers/srv_1/members') return [200, { members: [{ sub: 'u2', email: 'Venn@eksempel.no', name: 'Venn' }] }];
  return [404, {}];
};

function fakeSpawn() {
  const calls = [];
  const spawn = (bin, args, opts) => {
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
    p.killed = false; p.kill = () => { p.killed = true; setImmediate(() => p.emit('exit', null, 'SIGTERM')); };
    calls.push({ bin, args, opts, proc: p });
    return p;
  };
  return { spawn, calls };
}
const quietLog = () => { const lines = []; const f = (...a) => lines.push(a.join(' ')); return { lines, log: f, warn: f, error: f }; };
const wait = (cond, ms = 2000) => new Promise((ok, fail) => { const t0 = Date.now(); const i = setInterval(() => { if (cond()) { clearInterval(i); ok(); } else if (Date.now() - t0 > ms) { clearInterval(i); fail(new Error('tidsavbrudd')); } }, 5); });

function make({ store = memoryStore(), env = {}, spawn = fakeSpawn(), log = quietLog(), synced = [], delays } = {}) {
  const members = { async sync(list) { synced.push(...list); return { created: list.length, linked: 0 }; } };
  const s = createSkjoldCloud({ store, members, env: { SKJOLD_CLOUD_URL: url, ...env }, log, spawn: spawn.spawn, version: '9.9.9',
    delays: delays || { pair: () => 10, tunnel: () => 5 } });
  return { s, store, spawn, log, synced };
}

test('instance_id er 32 tegn A-Za-z0-9', () => {
  const id = newInstanceId();
  assert.match(id, /^[A-Za-z0-9]{32}$/);
  assert.notEqual(id, newInstanceId());
});

test('ventetidene følger avtalen', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(pairDelay), [30000, 60000, 120000, 240000, 1800000]);
  assert.deepEqual([0, 1, 2, 5, 6, 9].map(tunnelDelay), [1000, 2000, 4000, 32000, 60000, 60000]);
});

test('kobler til ved oppstart med SKJOLD_CLOUD_KEY og lagrer svaret', async () => {
  handler = normal();
  const { s, store, spawn, synced } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_test', SKJOLD_CLOUD_UPSTREAM: 'notat-web' } });
  await s.init();
  const pair = requests.find(r => r.path === '/api/cloud/pair/auto');
  assert.equal(pair.method, 'POST');
  assert.equal(pair.auth, 'Bearer skk_test');
  assert.equal(pair.body.kind, KIND);
  assert.equal(pair.body.kind, 'skjold-notat');
  assert.equal(pair.body.port, 80);
  assert.equal(pair.body.upstream, 'notat-web');
  assert.equal(pair.body.version, '9.9.9');
  assert.equal(pair.body.urls.remote, '');
  assert.match(pair.body.urls.local[0], /^http:\/\/[\d.]+:80$/);
  assert.match(pair.body.instance_id, /^[A-Za-z0-9]{32}$/);
  assert.ok(pair.body.redirect_uris.every(u => u.endsWith('/api/auth/skjold/callback')));
  assert.equal(await store.get('skjold_instance_id'), pair.body.instance_id);
  assert.equal(JSON.parse(await store.get('skjold_pairing')).server_secret, 'hemmelig-server');

  const st = s.status();
  assert.equal(st.connected, true);
  assert.equal(st.auto, true);
  assert.equal(st.source, 'miljø');
  assert.equal(st.account.email, 'eier@eksempel.no');
  assert.equal(st.url, 'https://notat-eier.eksempel.no');
  assert.equal(st.oidc, true);
  assert.equal(s.publicUrl(), 'https://notat-eier.eksempel.no');
  assert.equal(s.oidc().client_id, 'klient');

  // Oppdatering og medlemmer med Basic server_id:server_secret
  await wait(() => synced.length === 2);
  const put = requests.find(r => r.method === 'PUT');
  assert.equal(put.auth, 'Basic ' + Buffer.from('srv_1:hemmelig-server').toString('base64'));
  assert.equal(put.body.urls.remote, 'https://notat-eier.eksempel.no');
  assert.ok(put.body.redirect_uris.includes('https://notat-eier.eksempel.no/api/auth/skjold/callback'));
  assert.equal(synced[0].email, 'eier@eksempel.no', 'eieren synkes først');
  assert.equal(synced[1].email, 'Venn@eksempel.no');
  assert.equal(await s.isMember('venn@eksempel.no'), true);
  assert.equal(spawn.calls.length, 1);
  s.stop();
});

test('hemmeligheter går ikke til status eller logg', async () => {
  handler = normal();
  const { s, log } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_hemmelig' } });
  await s.init();
  await wait(() => requests.some(r => r.path.endsWith('/members')));
  const text = JSON.stringify(s.status()) + log.lines.join('\n');
  for (const secret of ['hemmelig-server', 'hemmelig-oidc', 'hemmelig-tunnel', 'skk_hemmelig']) assert.ok(!text.includes(secret), secret);
  s.stop();
});

test('samme instance_id ved ny kobling av samme server', async () => {
  handler = normal();
  const store = memoryStore();
  const a = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_a' } });
  await a.s.init(); const first = a.s.instanceId; await a.s.disconnect(); a.s.stop();
  const b = make({ store });
  await b.s.init(); await b.s.setKey('skk_b');
  const ids = requests.filter(r => r.path === '/api/cloud/pair/auto').map(r => r.body.instance_id);
  assert.deepEqual(ids, [first, first]);
  b.s.stop();
});

test('401 invalid_client: vises i status og prøves ikke igjen før nøkkelen er byttet', async () => {
  handler = normal(() => [401, { error: 'invalid_client' }]);
  const store = memoryStore();
  const a = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_feil' } });
  await a.s.init();
  assert.equal(a.s.status().connected, false);
  assert.equal(a.s.status().error.code, 'invalid_client');
  assert.equal(a.s.status().retry_at, null);
  await new Promise(r => setTimeout(r, 50));
  assert.equal(requests.length, 1, 'ingen nye forsøk');

  // Omstart med samme nøkkel: ingen ny kobling
  const b = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_feil' } });
  await b.s.init();
  assert.equal(requests.length, 1);
  assert.equal(b.s.status().error.code, 'invalid_client');

  // Ny nøkkel: kobler
  handler = normal();
  const c = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_ny' } });
  await c.s.init();
  assert.equal(c.s.status().connected, true);
  assert.equal(c.s.status().error, null);
  c.s.stop();
});

test('429 og 5xx: prøver igjen med ventetid', async () => {
  let n = 0;
  handler = normal(() => (++n === 1 ? [429, {}] : n === 2 ? [503, {}] : [200, SVAR]));
  const delaysUsed = [];
  const { s } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_test' }, delays: { pair: i => { delaysUsed.push(i); return 10; }, tunnel: () => 5 } });
  await s.init();
  assert.equal(s.status().connected, false);
  assert.equal(s.status().error.code, 'retry');
  assert.ok(s.status().retry_at);
  await wait(() => s.status().connected);
  assert.equal(requests.filter(r => r.path === '/api/cloud/pair/auto').length, 3);
  assert.deepEqual(delaysUsed, [0, 1], 'økende ventetid');
  assert.equal(s.status().error, null);
  s.stop();
});

test('nettverksfeil: prøver igjen', async () => {
  const { s } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_test', SKJOLD_CLOUD_URL: 'http://127.0.0.1:1' } });
  await s.init();
  assert.equal(s.status().error.code, 'retry');
  s.stop();
});

test('tunnel: tokenet går i miljøet, ikke som argument, og cloudflared startes på nytt', async () => {
  handler = normal();
  const { s, spawn } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  await s.init();
  assert.equal(spawn.calls.length, 1);
  const c = spawn.calls[0];
  assert.equal(c.bin, 'cloudflared');
  assert.deepEqual(c.args, ['tunnel', '--no-autoupdate', 'run']);
  assert.equal(c.opts.env.TUNNEL_TOKEN, 'hemmelig-tunnel');
  assert.ok(!c.args.join(' ').includes('hemmelig-tunnel'));
  assert.equal(s.status().tunnel.running, true);

  c.proc.emit('exit', 1, null);
  await wait(() => spawn.calls.length === 2);
  assert.equal(spawn.calls[1].opts.env.TUNNEL_TOKEN, 'hemmelig-tunnel');

  await s.disconnect();
  assert.equal(spawn.calls[1].proc.killed, true);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(spawn.calls.length, 2, 'ingen omstart etter frakobling');
  s.stop();
});

test('ingen tunnel uten token', async () => {
  handler = normal(() => [200, { ...SVAR, remote: { enabled: false, error: 'ikke tilgjengelig' } }]);
  const { s, spawn } = make({ env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  await s.init();
  assert.equal(spawn.calls.length, 0);
  assert.equal(s.publicUrl(), '');
  assert.equal(s.status().remote.error, 'ikke tilgjengelig');
  s.stop();
});

test('kobler ikke på nytt når tjenesten allerede er koblet', async () => {
  handler = normal();
  const store = memoryStore();
  const a = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  // Oppdatering og medlemssynk går parallelt. Vent på begge ved hver
  // oppstart så et sent svar fra første instans ikke teller for den neste.
  const oppstart = () => wait(() =>
    requests.some(r => r.path.endsWith('/members')) &&
    requests.some(r => r.method === 'PUT' && r.path === '/api/cloud/servers/srv_1'));
  await a.s.init();
  await oppstart();
  a.s.stop();
  requests.length = 0;

  const b = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  await b.s.init();
  await oppstart();
  assert.equal(requests.filter(r => r.path === '/api/cloud/pair/auto').length, 0);
  assert.ok(requests.some(r => r.method === 'PUT'), 'oppdaterer navn, versjon og adresser ved oppstart');
  assert.equal(b.s.status().connected, true);
  assert.equal(b.spawn.calls.length, 1, 'tunnelen startes fra lagret svar');
  await assert.rejects(b.s.setKey('skk_annen'), e => e.code === 409);
  b.s.stop();
});

test('nøkkel fra innstillingene kobler med en gang', async () => {
  handler = normal();
  const { s, store } = make();
  await s.init();
  assert.equal(requests.length, 0, 'ingen nøkkel, ingen kobling');
  await assert.rejects(s.setKey('feil'), e => e.code === 400);
  const st = await s.setKey(' skk_fra_admin ');
  assert.equal(st.connected, true);
  assert.equal(st.source, 'innstillinger');
  assert.equal(requests[0].auth, 'Bearer skk_fra_admin');
  assert.equal(await store.get('skjold_key'), 'skk_fra_admin');
  s.stop();
});

test('koble fra: miljønøkkelen brukes ikke igjen før en admin legger inn nøkkel', async () => {
  handler = normal();
  const store = memoryStore();
  const a = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  await a.s.init();
  const st = await a.s.disconnect();
  assert.equal(st.connected, false);
  assert.equal(st.paused, true);
  assert.equal(a.s.publicUrl(), '');
  assert.equal(a.s.oidc(), null);
  assert.equal(await store.get('skjold_pairing'), null);
  a.s.stop();
  requests.length = 0;

  const b = make({ store, env: { SKJOLD_CLOUD_KEY: 'skk_test' } });
  await b.s.init();
  assert.equal(requests.length, 0);
  b.s.stop();
});
