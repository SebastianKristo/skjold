// Oppsettsveiviseren: navn og rolle, Tailscale-status (falsk tailscale), forslag til jobber, jobber med ett trykk og
// «Test tilkobling» med forklaring. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { startServer, falskTailscale, ventPå } = require('./hjelp');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oppsett-test-'));
const KILDE = path.join(TMP, 'kilde');
const STATUS = { BackendState: 'Running', Version: '1.80.0-t', MagicDNSSuffix: 'eksempel.ts.net', CurrentTailnet: { Name: 'eksempel.ts.net' },
  Self: { DNSName: 'hjemme.eksempel.ts.net.', HostName: 'hjemme', TailscaleIPs: ['100.64.0.10'], OS: 'linux' },
  Peer: { a: { DNSName: 'hytta.eksempel.ts.net.', HostName: 'hytta', TailscaleIPs: ['100.64.0.20'], OS: 'linux', Online: true } } };
let s, lxc;
before(async () => {
  for (const d of ['appdata/skjold-musikk', 'appdata/skjold-drive', 'appdata/plex', 'musikk', 'bilder', 'drive', 'filmer']) fs.mkdirSync(path.join(KILDE, d), { recursive: true });
  const bin = falskTailscale(path.join(TMP, 'bin'), STATUS);
  s = await startServer({ kilde: KILDE, env: { PATH: bin + path.delimiter + process.env.PATH } });
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
  const NL = { ...STATUS, BackendState: 'NeedsLogin', Self: { ...STATUS.Self, TailscaleIPs: [] }, Peer: {} };
  const bin2 = falskTailscale(path.join(TMP, 'bin2'), NL);
  // I en Docker-basert testkjører finnes /.dockerenv også i den simulerte LXC-prosessen.
  const lxcMiljo = path.join(TMP, 'lxc.cjs');
  fs.writeFileSync(lxcMiljo, `const fs = require('node:fs');
const finnes = fs.existsSync;
fs.existsSync = p => p === '/.dockerenv' ? false : finnes(p);
`);
  lxc = await startServer({ env: { NODE_OPTIONS: '--require "' + lxcMiljo + '"', PATH: bin2 + path.delimiter + process.env.PATH, HYTTE_DOCKER: '0' } });
  assert.strictEqual((await lxc.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
});
after(() => { s && s.stop(); lxc && lxc.stop(); fs.rmSync(TMP, { recursive: true, force: true }) });

test('veiviseren vises ved første start, og navn og rolle lagres', async () => {
  let w = (await s.api('/api/whoami')).body; assert.strictEqual(w.oppsett, false);
  const o = (await s.api('/api/oppsett')).body;
  assert.strictEqual(o.done, undefined);
  assert.strictEqual(o.suggestedName, 'hjemme');
  assert.match(o.pubkey || 'ssh-ed25519', /^ssh-ed25519/);
  assert.strictEqual((await s.api('/api/oppsett', { body: { role: 'alt' } })).status, 400);
  assert.strictEqual((await s.api('/api/oppsett', { body: { name: '<script>' } })).status, 400);
  const r = await s.api('/api/oppsett', { body: { name: 'Hjemme', role: 'begge' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await s.api('/api/state')).body.site, 'Hjemme');
  assert.strictEqual((await s.api('/api/oppsett', { body: { done: true } })).status, 200);
  w = (await s.api('/api/whoami')).body; assert.strictEqual(w.oppsett, true);
});

test('Tailscale: viser innlogget maskin, tailnet og maskinene', async () => {
  const t = (await s.api('/api/tailscale')).body;
  assert.strictEqual(t.installed, true);
  assert.strictEqual(t.docker, true);
  assert.strictEqual(t.loggedIn, true);
  assert.strictEqual(t.tailnet, 'eksempel.ts.net');
  assert.deepStrictEqual(t.self, { name: 'hjemme', ip: '100.64.0.10', dns: 'hjemme.eksempel.ts.net' });
  assert.strictEqual(t.peers, 1);
  await ventPå(async () => (await s.api('/api/tailnet/devices')).body.some(n => n.name === 'hytta'), 40000, 'fant ikke hytta');
  // I Docker kjører ikke Backup «tailscale up» selv, men forklarer Unraid-pluginen
  const up = await s.api('/api/tailscale/up', { body: {} });
  assert.strictEqual(up.status, 400);
  assert.match(up.body.error, /Tailscale-pluginen/);
});

test('Tailscale i LXC: «tailscale up» gir innloggingslenken, og auth-nøkkelen sjekkes', async () => {
  const t = (await lxc.api('/api/tailscale')).body;
  assert.strictEqual(t.loggedIn, false);
  assert.strictEqual(t.state, 'NeedsLogin');
  assert.strictEqual((await lxc.api('/api/tailscale/up', { body: { authKey: 'feil' } })).status, 400);
  const up = await lxc.api('/api/tailscale/up', { body: {} });
  assert.strictEqual(up.status, 200, JSON.stringify(up.body));
  assert.strictEqual(up.body.url, 'https://login.tailscale.com/a/test123');
});

test('forslag til første jobber, og jobbene lages med ett trykk', async () => {
  const o = (await s.api('/api/oppsett')).body;
  const stier = o.suggestions.map(x => path.relative(KILDE, x.path)).sort();
  assert.deepStrictEqual(stier, ['appdata/skjold-drive', 'appdata/skjold-musikk', 'bilder', 'drive', 'musikk']);
  const r = (await s.api('/api/oppsett/jobber', { body: { jobs: o.suggestions, time: '03:15', retentionDays: 90 } })).body;
  assert.strictEqual(r.made.length, 5, JSON.stringify(r));
  assert.ok(r.made.every(j => j.schedule.type === 'daily' && j.schedule.time === '03:15' && j.retentionDays === 90));
  assert.ok(r.made.find(j => j.path.endsWith('bilder')).excludes.includes('thumbs/'));
  // Andre gang: finnes allerede, og forslagene er merket
  const r2 = (await s.api('/api/oppsett/jobber', { body: { jobs: o.suggestions.slice(0, 1) } })).body;
  assert.strictEqual(r2.made.length, 0);
  assert.match(r2.errors[0].error, /Finnes allerede/);
  assert.ok((await s.api('/api/oppsett')).body.suggestions.every(x => x.exists));
  // Utenfor den lokale kilden avvises
  const r3 = (await s.api('/api/oppsett/jobber', { body: { jobs: [{ node: 'Denne serveren', path: '/etc' }] } })).body;
  assert.match(r3.errors[0].error, /Mappa må ligge under/);
});

test('«Test tilkobling» forklarer vanlige feil', async () => {
  assert.strictEqual((await s.api('/api/nodes/gammel-nas', { method: 'PATCH', body: { host: '127.0.0.1', port: 1, user: 'root' } })).status, 200);
  const r = (await s.api('/api/nodes/gammel-nas/test', { method: 'POST' })).body;
  assert.strictEqual(r.ok, false);
  // Med ssh installert: «Connection refused». Uten ssh (som i noen testmiljøer): at klienten mangler.
  assert.match(r.hint, /SSH kjører ikke|svarer ikke|SSH-klienten mangler/);
  const lok = (await s.api('/api/nodes/' + encodeURIComponent('Denne serveren') + '/test', { method: 'POST' })).body;
  assert.strictEqual(lok.ok, true, JSON.stringify(lok));
});

test('installasjoner med jobber fra før får ikke veiviseren', async () => {
  const cfgFil = path.join(lxc.data, 'config.json');
  const c = JSON.parse(fs.readFileSync(cfgFil, 'utf8'));
  assert.ok(!c.oppsett || !c.oppsett.done);
  const ny = await startServer({ env: { DATA_DIR: s.data } });   // samme data som s, som har jobber
  try { const c2 = JSON.parse(fs.readFileSync(path.join(s.data, 'config.json'), 'utf8')); assert.strictEqual(c2.oppsett.done, true) } finally { ny.proc.kill() }
});
