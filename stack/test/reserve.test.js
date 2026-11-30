// Reserve på hytta: vakten ved oppstart og reserve-modus i Skjold Cloud-koblingen. Kjør med: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createCloud } = require('../cloud');
const R = require('../reserve');

const svar = list => { const kall = []; const f = async u => { kall.push(u); const x = list.length > 1 ? list.shift() : list[0]; if (x instanceof Error) throw x; return { ok: true, status: 200, json: async () => x } }; return { f, kall } };
const klokke = () => { let t = 0; return { now: () => t, sleep: async ms => { t += ms } } };

test('vakten: av uten SKJOLD_RESERVE_VAKT, og leser stedet', () => {
  assert.equal(R.vaktFraMiljø({}, 'stack'), null);
  assert.equal(R.vaktFraMiljø({ SKJOLD_RESERVE_VAKT: 'http://100.64.0.3:8090/', SKJOLD_RESERVE_STED: 'hytta' }, 'stack').sted, 'hytta');
  assert.equal(R.stedFraMiljø({}), '');
  assert.equal(R.stedFraMiljø({ SKJOLD_RESERVE_VAKT: 'x' }), 'hjem');
});

test('hjem venter mens hytta leder, og starter når hjem leder', async () => {
  const s = svar([{ svar: 'hvile', leder: 'hytta' }, { svar: 'leder', leder: 'hjem' }]);
  const c = R.vaktFraMiljø({ SKJOLD_RESERVE_VAKT: 'http://vakt', SKJOLD_RESERVE_NOKKEL: 'n' }, 'stack');
  assert.equal(await R.ventPåLedelse(c, { fetch: s.f, ...klokke() }), 'leder');
  assert.equal(s.kall[0], 'http://vakt/api/reserve/vakt?tjeneste=stack&sted=hjem');
});

test('hjem starter uten svar etter ventetiden; hytta venter alltid på «leder»', async () => {
  const c = R.vaktFraMiljø({ SKJOLD_RESERVE_VAKT: 'http://vakt', SKJOLD_RESERVE_VENT: '1' }, 'stack');
  assert.equal(await R.ventPåLedelse(c, { fetch: svar([new Error('ECONNREFUSED')]).f, ...klokke() }), 'ukjent');
  const h = R.vaktFraMiljø({ SKJOLD_RESERVE_VAKT: 'http://vakt', SKJOLD_RESERVE_STED: 'hytta', SKJOLD_RESERVE_VENT: '0' }, 'stack');
  const s = svar([new Error('x'), new Error('x'), { svar: 'leder', leder: 'hytta' }]);
  assert.equal(await R.ventPåLedelse(h, { fetch: s.f, ...klokke() }), 'leder');
  assert.equal(s.kall.length, 3);
});

test('reserve-modus: kopien av cloud.json gir samme tunnel, uten ny kobling og uten PUT', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stack-reserve-'));
  fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ instance_id: 'Abc123Abc123Abc123Abc123Abc123Ab',
    pairing: { server_id: 'srv_1', server_secret: 's', oidc: { client_id: 'c', client_secret: 'k', issuer: 'https://hjem.eksempel.no' }, remote: { enabled: true, url: 'https://stack.eksempel.no' }, tunnel_token: 'tunnel-token' } }));
  const kall = [], tokens = [];
  const cloud = createCloud({ dataDir: dir, reserve: true, env: { SKJOLD_CLOUD_KEY: 'skk_nokkel_12345' }, fetchImpl: async (u) => { kall.push(u); return { status: 200, json: async () => ({}) } },
    tunnel: { start: t => tokens.push(t), stop() {}, status: () => ({}) }, log: () => {} });
  await cloud.start();
  await cloud.pair({ force: true });
  assert.deepEqual(tokens, ['tunnel-token']);
  assert.deepEqual(kall, []);
  assert.equal(cloud.instanceId(), 'Abc123Abc123Abc123Abc123Abc123Ab');
  fs.rmSync(dir, { recursive: true, force: true });
});
