// Backupstedene (nedtrekkslista oppe til høyre) og filteret i Tailscale-visningen. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { startServer, falskTailscale, ventPå, ledigPort } = require('./hjelp');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'steder-test-'));
let hjem, hytta;
before(async () => {
  const port = await ledigPort();
  const peer = (n, ip, on) => ({ DNSName: n + '.eksempel.ts.net.', HostName: n, TailscaleIPs: [ip], OS: 'linux', Online: on });
  const status = self => ({ BackendState: 'Running', Version: '1.80.0', MagicDNSSuffix: 'eksempel.ts.net', CurrentTailnet: { Name: 'eksempel.ts.net' },
    Self: { DNSName: self + '.eksempel.ts.net.', HostName: self, TailscaleIPs: [self === 'hjemme' ? '127.0.0.1' : '127.0.0.2'], OS: 'linux' },
    Peer: { a: peer(self === 'hjemme' ? 'hytta' : 'hjemme', self === 'hjemme' ? '127.0.0.2' : '127.0.0.1', true), b: peer('tower', '100.64.0.3', true),
      c: peer('telefon', '100.64.0.4', true), d: peer('gammel-pc', '100.64.0.5', false) } });
  const binB = falskTailscale(path.join(TMP, 'b'), status('hytta'));
  hytta = await startServer({ port, env: { PATH: binB + path.delimiter + process.env.PATH } });
  await hytta.api('/api/login', { body: { password: 'hemmelig-passord' } });
  await hytta.api('/api/oppsett', { body: { name: 'Hytta', done: true } });
  const binA = falskTailscale(path.join(TMP, 'a'), status('hjemme'));
  hjem = await startServer({ env: { PATH: binA + path.delimiter + process.env.PATH, SKJOLD_BACKUP_STED_PORT: String(port) } });
  await hjem.api('/api/login', { body: { password: 'hemmelig-passord' } });
  await hjem.api('/api/oppsett', { body: { name: 'Hjemme', done: true } });
  // Et sted lagt inn for hånd
  const f = path.join(hjem.data, 'config.json');
  assert.ok(fs.existsSync(f));
});
after(() => { hjem && hjem.stop(); hytta && hytta.stop(); fs.rmSync(TMP, { recursive: true, force: true }) });

test('/api/health forteller navnet på stedet', async () => {
  const h = (await hytta.api('/api/health')).body;
  assert.strictEqual(h.app, 'hytte'); assert.strictEqual(h.name, 'Hytta');
});

test('nedtrekkslista: dette stedet først og markert, det andre funnet i tailnetet', async () => {
  const l = await ventPå(async () => { const r = (await hjem.api('/api/steder?oppdater')).body.steder; return r && r.length >= 2 && r }, 20000, 'fant ikke hytta');
  assert.strictEqual(l[0].navn, 'Hjemme'); assert.strictEqual(l[0].gjeldende, true);
  const h = l.find(s => s.navn === 'Hytta');
  assert.ok(h, 'hytta mangler'); assert.strictEqual(h.online, true); assert.strictEqual(h.gjeldende, false);
  assert.match(h.adresse, /^http:\/\/hytta\.eksempel\.ts\.net:\d+$/);
  assert.ok(!l.some(s => s.navn === 'tower'), 'tower er ikke en Skjold Backup');
});

test('Tailscale-visningen: bare nodene Backup bruker er «relevante»', async () => {
  await ventPå(async () => (await hjem.api('/api/tailnet/devices')).body.length >= 4, 40000, 'tailnet');
  await hjem.api('/api/steder?oppdater');
  const s = (await hjem.api('/api/state')).body;
  assert.deepStrictEqual(s.relevante.sort(), ['hytta']);
  assert.deepStrictEqual(s.stedNoder, ['hytta']);
});
