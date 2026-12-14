// Skjold-adressen kommer med hjerteslaget: en Torden som ble koblet uten adresse (f.eks. før Skjold Cloud kjente
// Torden), ber om den i PUT-en, og tar imot tunnelen fra svaret. Skjold Cloud er falsk her (ingen nettkall).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCloud } = require('../src/cloud');

function oppsett(svarRemote) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'torden-adresse-'));
  fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ instance_id: 'inst_1', pairing: { server_id: 'srv_1', server_secret: 'hemmelig',
    oidc: { client_id: 'k', client_secret: 'h', issuer: 'https://hjem.eksempel.no' }, remote: { enabled: false }, tunnel_token: '' } }));
  const puts = [], tokens = [];
  const fetchImpl = async (url, o = {}) => {
    if ((o.method || 'GET') === 'PUT') puts.push(JSON.parse(o.body));
    return { status: 200, json: async () => ({ ok: true, server_id: 'srv_1', kommandoer: [], ...(svarRemote ? { remote: svarRemote } : {}) }) };
  };
  const tunnel = { start: t => tokens.push(t), stop() {}, status: () => ({}) };
  const cloud = createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: 'https://hjem.eksempel.no' }, fetchImpl, tunnel, log: () => {}, hjerteslagMs: 0 });
  return { cloud, puts, tokens, rydd: () => { cloud.stop(); fs.rmSync(dir, { recursive: true, force: true }) } };
}

test('hjerteslaget ber om adressen og tar imot tunnelen', async () => {
  const o = oppsett({ enabled: true, hostname: 'torden.eksempel.no', url: 'https://torden.eksempel.no', tunnel_id: 't1', tunnel_token: 'TOKEN' });
  try {
    await o.cloud.report();
    assert.deepEqual(o.puts[0].remote, { name: 'torden' });
    assert.equal(o.cloud.status().remote.enabled, true);
    assert.equal(o.cloud.publicUrl(), 'https://torden.eksempel.no');
    assert.deepEqual(o.tokens, ['TOKEN']);
    // neste hjerteslag: adressen finnes, så den bes ikke om igjen
    await o.cloud.report();
    assert.equal(o.puts[1].remote, undefined);
    assert.equal(o.puts[1].urls.remote, 'https://torden.eksempel.no');
  } finally { o.rydd() }
});

test('uten tunnel i svaret er alt som før', async () => {
  const o = oppsett(null);
  try {
    await o.cloud.report();
    assert.equal(o.cloud.status().remote.enabled, false);
    assert.deepEqual(o.tokens, []);
  } finally { o.rydd() }
});
