'use strict';
// «Logg inn med Skjold»: universell passkey (login_hint=passkey) bare med passkey=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lagSkjoldLogin } = require('../src/skjold-login');

const cloud = {
  connected: () => true,
  oidc: () => ({ issuer: 'https://hjem.eksempel.no', client_id: 'skjold_x', client_secret: 'skh_x' }),
  issuer: () => 'https://hjem.eksempel.no',
  publicUrl: () => '',
  webRedirect: async (b) => b + '/api/auth/skjold/callback',
  members: async () => [],
};
const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ issuer: 'https://hjem.eksempel.no', authorization_endpoint: 'https://hjem.eksempel.no/oauth/authorize', token_endpoint: 'https://hjem.eksempel.no/oauth/token' }) });

async function start(sti) {
  const login = lagSkjoldLogin({ store: {}, cloud, startØkt: () => {}, erTunnel: () => false, fetchImpl });
  const out = { code: 0, h: {} };
  const res = { writeHead(c, h) { out.code = c; out.h = h || {}; return res; }, end() { return res; } };
  await login.håndter({ method: 'GET', headers: { host: '192.168.1.20:8686' }, socket: {} }, res, new URL(sti, 'http://192.168.1.20:8686'));
  assert.equal(out.code, 302);
  return new URL(out.h.Location).searchParams;
}

test('login_hint=passkey bare med passkey=1', async () => {
  assert.equal((await start('/api/auth/skjold/start?passkey=1&til=/')).get('login_hint'), 'passkey');
  const uten = await start('/api/auth/skjold/start?til=/');
  assert.equal(uten.get('login_hint'), null);
  assert.equal(uten.get('client_id'), 'skjold_x');
});
