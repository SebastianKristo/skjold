// Tester for den automatiske koblingen til Skjold Cloud. Kjør med: node --test test/
// Bruker en falsk Skjold Cloud (lokal http-server) og en falsk spawn i stedet for cloudflared.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawn: realSpawn } = require('node:child_process');
const { createCloud, createTunnel, createRoutes, cloudTile } = require('../cloud');

const KEY = 'skk_testnokkel1234567890';
const SECRET = 'hemmelig-server-secret';
const TOKEN = 'hemmelig-tunnel-token';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await wait(10) }
  throw new Error('tidsavbrudd');
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'stack-cloud-'));
const ok = (remote = { enabled: true, hostname: 'stack-ola.skjold-lab.com', url: 'https://stack-ola.skjold-lab.com', tunnel_id: 't1', tunnel_token: TOKEN }) => ({
  status: 200, body: { server_id: 'srv_abc', server_secret: SECRET, oidc: { issuer: 'https://hjem.skjold-lab.com', client_id: 'skjold_test', client_secret: 'skh_test' },
    account: { sub: 'u1', email: 'ola@eksempel.no', name: 'Ola', picture: 'https://eksempel.no/ola.png' }, remote }
});

// Falsk Skjold Cloud. svar: liste med {status, body} som brukes i rekkefølge for pair/auto (siste gjentas).
async function fakeCloud(svar = [ok()]) {
  const calls = [];
  const srv = http.createServer((req, res) => {
    const c = [];
    req.on('data', d => c.push(d));
    req.on('end', () => {
      const raw = Buffer.concat(c).toString();
      const call = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null };
      calls.push(call);
      let r = { status: 200, body: { ok: true } };
      if (req.url === '/api/cloud/pair/auto') { const n = calls.filter(x => x.url === req.url).length; r = svar[Math.min(n, svar.length) - 1] }
      res.writeHead(r.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + srv.address().port, calls, pairs: () => calls.filter(c => c.url === '/api/cloud/pair/auto'), close: () => new Promise(r => srv.close(r)) };
}

// Falsk spawn: husker hvert kall og lar testen avslutte «prosessen».
function fakeSpawn() {
  const runs = [];
  const fn = (file, args, opts) => {
    const p = new EventEmitter();
    p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
    p.killed = false; p.kill = () => { p.killed = true };
    runs.push({ file, args, env: opts.env, proc: p });
    return p;
  };
  fn.runs = runs;
  return fn;
}

function make(dir, cloudUrl, extra = {}) {
  const spawn = extra.spawn || fakeSpawn();
  const logs = [];
  const tunnel = createTunnel({ spawn, bin: '/usr/bin/cloudflared', log: m => logs.push(m), baseMs: 20, maxMs: 80 });
  const cloud = createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: cloudUrl, SKJOLD_CLOUD_KEY: KEY, ...(extra.env || {}) },
    tunnel, log: m => logs.push(m), version: '1.2.3', port: 7575, retryMs: 30, retryMaxMs: 200, localHost: () => '192.168.1.20' });
  return { cloud, spawn, logs, tunnel };
}

test('kobler til ved oppstart og lagrer svaret på serveren', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const { cloud, spawn, logs } = make(dir, fc.url); t.after(() => cloud.stop());
  const s = await cloud.start();
  assert.equal(s.state, 'koblet');
  assert.equal(s.connected, true);
  assert.equal(s.auto, true);
  assert.equal(s.account.email, 'ola@eksempel.no');
  assert.equal(s.remote.url, 'https://stack-ola.skjold-lab.com');

  const [c] = fc.pairs();
  assert.equal(c.method, 'POST');
  assert.equal(c.headers.authorization, 'Bearer ' + KEY);
  assert.equal(c.body.kind, 'skjold-stack');
  assert.equal(c.body.port, 7575);
  assert.equal(c.body.upstream, '127.0.0.1');
  assert.deepEqual(c.body.redirect_uris, ['http://192.168.1.20:7575/api/auth/skjold/callback']);
  assert.deepEqual(c.body.urls, { remote: '', local: ['http://192.168.1.20:7575'] });
  assert.match(c.body.instance_id, /^[A-Za-z0-9]{32}$/);
  assert.equal(c.body.version, '1.2.3');

  const file = path.join(dir, 'cloud.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.instance_id, c.body.instance_id);
  assert.equal(saved.pairing.server_secret, SECRET);
  assert.equal(saved.pairing.tunnel_token, TOKEN);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

  // Ingen hemmeligheter i status (det nettleseren får) eller i loggen.
  const out = JSON.stringify(s) + logs.join('\n');
  for (const x of [SECRET, TOKEN, KEY]) assert.ok(!out.includes(x), 'lekker ' + x);

  // Tunnelen: tokenet i miljøet, aldri som argument.
  assert.equal(spawn.runs.length, 1);
  assert.deepEqual(spawn.runs[0].args, ['tunnel', '--no-autoupdate', 'run']);
  assert.equal(spawn.runs[0].env.TUNNEL_TOKEN, TOKEN);
  assert.ok(!spawn.runs[0].args.join(' ').includes(TOKEN));
});

test('instance_id lages én gang og brukes igjen', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const a = make(dir, fc.url).cloud;
  const id = a.instanceId();
  a.stop();
  const b = make(dir, fc.url).cloud; t.after(() => b.stop());
  assert.equal(b.instanceId(), id);
  await b.start();
  assert.equal(fc.pairs()[0].body.instance_id, id);
});

test('kobler ikke på nytt når Stack allerede er koblet, men melder fra om adressene', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const a = make(dir, fc.url); await a.cloud.start(); a.cloud.stop();
  const b = make(dir, fc.url); t.after(() => b.cloud.stop());
  const s = await b.cloud.start();
  assert.equal(s.state, 'koblet');
  await until(() => fc.calls.some(c => c.method === 'PUT'));
  assert.equal(fc.pairs().length, 1, 'skal ikke koble på nytt');
  const put = fc.calls.find(c => c.method === 'PUT');
  assert.equal(put.url, '/api/cloud/servers/srv_abc');
  assert.equal(put.headers.authorization, 'Basic ' + Buffer.from('srv_abc:' + SECRET).toString('base64'));
  assert.equal(put.body.urls.remote, 'https://stack-ola.skjold-lab.com');
  // Tunnelen startes igjen fra det lagrede tokenet.
  assert.equal(b.spawn.runs.length, 1);
  assert.equal(b.spawn.runs[0].env.TUNNEL_TOKEN, TOKEN);
});

test('401: ugyldig nøkkel gir ingen nye forsøk før nøkkelen byttes', async t => {
  const fc = await fakeCloud([{ status: 401, body: { error: 'invalid_client' } }]); t.after(fc.close);
  const dir = tmp();
  const a = make(dir, fc.url); t.after(() => a.cloud.stop());
  const s = await a.cloud.start();
  assert.equal(s.state, 'ugyldig');
  assert.equal(s.connected, false);
  assert.match(s.error, /ugyldig/);
  assert.ok(a.logs.some(l => /401/.test(l)));
  await wait(150);
  assert.equal(fc.pairs().length, 1, 'skal ikke prøve igjen');

  // Omstart med samme nøkkel: fortsatt ingen nye forsøk.
  const b = make(dir, fc.url); t.after(() => b.cloud.stop());
  assert.equal((await b.cloud.start()).state, 'ugyldig');
  assert.equal(fc.pairs().length, 1);

  // Ny nøkkel fra innstillingene: prøver igjen.
  const r = await b.cloud.setKey('skk_nynokkel1234567890');
  assert.equal(r.status.state, 'ugyldig');
  assert.equal(fc.pairs().length, 2);
  assert.equal(fc.pairs()[1].headers.authorization, 'Bearer skk_nynokkel1234567890');
});

test('429 og 5xx: prøver igjen med økende ventetid', async t => {
  const fc = await fakeCloud([{ status: 429, body: { error: 'slow_down' } }, { status: 503, body: {} }, ok({ enabled: false })]); t.after(fc.close);
  const { cloud } = make(tmp(), fc.url); t.after(() => cloud.stop());
  const s = await cloud.start();
  assert.equal(s.state, 'venter');
  assert.ok(s.nextRetryAt > Date.now());
  await until(() => cloud.status().state === 'koblet', 3000);
  assert.equal(fc.pairs().length, 3);
  assert.equal(cloud.status().remote.enabled, false);
});

test('cloudflared startes på nytt med økende ventetid', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const { cloud, spawn } = make(tmp(), fc.url); t.after(() => cloud.stop());
  await cloud.start();
  assert.equal(spawn.runs.length, 1);
  spawn.runs[0].proc.emit('exit', 1);
  await until(() => spawn.runs.length === 2);
  const t1 = Date.now();
  spawn.runs[1].proc.emit('exit', 1);
  await until(() => spawn.runs.length === 3);
  assert.ok(Date.now() - t1 >= 35, 'andre omstart skal vente lenger');
  assert.equal(spawn.runs[2].env.TUNNEL_TOKEN, TOKEN);
  assert.equal(cloud.status().tunnel.restarts, 2);
});

test('uten tunnel-token startes ikke cloudflared', async t => {
  const fc = await fakeCloud([ok({ enabled: false, error: 'fjerntilgang er bare for administratorer' })]); t.after(fc.close);
  const { cloud, spawn } = make(tmp(), fc.url); t.after(() => cloud.stop());
  const s = await cloud.start();
  assert.equal(s.state, 'koblet');
  assert.equal(s.remote.enabled, false);
  assert.equal(s.remote.error, 'fjerntilgang er bare for administratorer');
  assert.equal(spawn.runs.length, 0);
});

test('API: status, ny nøkkel og koble fra', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const { cloud, spawn } = make(dir, fc.url, { env: { SKJOLD_CLOUD_KEY: '' } }); t.after(() => cloud.stop());
  const handle = createRoutes(cloud);
  const srv = http.createServer(async (req, res) => { if (!(await handle(req, res, new URL(req.url, 'http://x').pathname))) res.writeHead(404).end() });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); t.after(() => new Promise(r => srv.close(r)));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const api = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: body ? { 'content-type': 'application/json', ...headers } : headers, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json() };
  };

  assert.equal((await cloud.start()).state, 'av');
  let r = await api('GET', '/api/cloud');
  assert.equal(r.data.state, 'av');
  assert.equal(r.data.hasKey, false);

  // Andre nettsider får ikke bytte nøkkelen.
  r = await api('PUT', '/api/cloud/key', { key: KEY }, { origin: 'https://ond.eksempel.no' });
  assert.equal(r.status, 403);
  r = await fetch(base + '/api/cloud/key', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ key: KEY }) });
  assert.equal(r.status, 415);
  r = await api('PUT', '/api/cloud/key', { key: 'feil' });
  assert.equal(r.status, 400);
  assert.equal(fc.pairs().length, 0);

  r = await api('PUT', '/api/cloud/key', { key: KEY });
  assert.equal(r.status, 200);
  assert.equal(r.data.state, 'koblet');
  assert.equal(r.data.keySource, 'admin');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'cloud.json'), 'utf8')).key, KEY);
  r = await api('GET', '/api/cloud');
  for (const x of [SECRET, TOKEN, KEY]) assert.ok(!JSON.stringify(r.data).includes(x), 'lekker ' + x);

  const tile = cloudTile(cloud);
  assert.equal(tile.key, 'skjold-cloud');
  assert.equal(tile.url, fc.url);

  r = await api('DELETE', '/api/cloud');
  assert.equal(r.status, 200);
  assert.equal(r.data.status.state, 'av');
  assert.ok(fc.calls.some(c => c.method === 'DELETE' && c.url === '/api/cloud/servers/srv_abc'));
  assert.equal(spawn.runs[0].proc.killed, true, 'tunnelen skal stoppes');
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'cloud.json'), 'utf8'));
  assert.equal(saved.pairing, undefined);
  assert.equal(saved.key, undefined);
  assert.equal(cloudTile(cloud), null);
});

test('etter «Koble fra» kobler ikke miljønøkkelen til igjen av seg selv', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const a = make(dir, fc.url); await a.cloud.start(); await a.cloud.disconnect(); a.cloud.stop();
  const b = make(dir, fc.url); t.after(() => b.cloud.stop());
  const s = await b.cloud.start();
  assert.equal(s.state, 'av');
  assert.equal(s.paused, true);
  assert.equal(fc.pairs().length, 1);
  assert.equal((await b.cloud.connect()).state, 'koblet');
  assert.equal(fc.pairs().length, 2);
});

test('server.js starter og kobler til med SKJOLD_CLOUD_KEY', async t => {
  const fc = await fakeCloud([ok({ enabled: false })]); t.after(fc.close);
  const dir = tmp();
  const port = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) });
  const child = realSpawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, SKJOLD_CLOUD_URL: fc.url, SKJOLD_CLOUD_KEY: KEY, CLOUDFLARED_BIN: '/finnes/ikke' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  child.stdout.on('data', d => { out += d }); child.stderr.on('data', d => { out += d });
  t.after(() => child.kill('SIGTERM'));
  let s;
  await until(async () => {
    try { s = await (await fetch('http://127.0.0.1:' + port + '/api/cloud')).json(); return s.state === 'koblet' } catch (e) { return false }
  }, 8000);
  assert.equal(s.account.email, 'ola@eksempel.no');
  assert.ok(!out.includes(SECRET) && !out.includes(KEY), 'hemmeligheter i loggen');
  // index.html skal ikke få hemmelighetene bakt inn.
  const html = await (await fetch('http://127.0.0.1:' + port + '/')).text();
  assert.ok(!html.includes(SECRET) && !html.includes(KEY));
});

test('Skjold-adressen er på som standard (bak «Logg inn med Skjold»), og kan slås av', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const a = make(tmp(), fc.url); t.after(() => a.cloud.stop());
  await a.cloud.start();
  assert.deepEqual(fc.calls.find(c => c.url === '/api/cloud/pair/auto').body.remote, { name: 'stack' });
  const fc2 = await fakeCloud(); t.after(fc2.close);
  const b = make(tmp(), fc2.url, { env: { SKJOLD_CLOUD_REMOTE: 'av' } }); t.after(() => b.cloud.stop());
  await b.cloud.start();
  assert.deepEqual(fc2.calls.find(c => c.url === '/api/cloud/pair/auto').body.remote, { enabled: false });
});

test('en koblingsnøkkel uten valgt sky skal aldri sendes ut', async t => {
  let sendt = false;
  const cloud = createCloud({
    dataDir: tmp(), env: { SKJOLD_CLOUD_KEY: KEY },
    fetchImpl: async () => { sendt = true; throw new Error('Uventet kall') },
    log: () => {},
  });
  t.after(() => cloud.stop());
  await cloud.start();
  assert.equal(sendt, false);
  assert.equal(cloud.status().connected, false);
  assert.equal(cloud.status().cloudUrl, '');
});
