'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createLogin } = require('../skjold-login');

const cloud = { oidc: () => ({ issuer: 'https://hjem.skjold-lab.com', client_id: 'skjold_x', client_secret: 'skh_x' }), publicUrl: () => 'https://stack.skjold-lab.com',
  serverId: () => 'srv_a', members: async () => [{ sub: 'sub_eier', email: 'eier@eksempel.no' }] };
const fakeFetch = sub => async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/oauth/token') ? { access_token: 'at' } : { sub, email: sub + '@eksempel.no' }) });
function call(login, p, headers = {}) {
  const url = new URL(p, 'http://x'), out = { code: 0, h: {} };
  const res = { writeHead(c, h) { out.code = c; out.h = h || {}; return res }, end() { return res } };
  return login({ method: 'GET', headers, url: p }, res, url).then(done => ({ done, ...out }));
}
const tunnel = (extra = {}) => ({ 'cf-connecting-ip': '1.2.3.4', ...extra });
const ny = sub => createLogin({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'stack-')), cloud, fetchImpl: fakeFetch(sub) });

test('hjemmenettet er åpent, tunnelen krever innlogging', async () => {
  const login = ny('sub_eier');
  assert.equal((await call(login, '/')).done, false);
  const r = await call(login, '/', tunnel());
  assert.equal(r.code, 302); assert.match(r.h.Location, /^\/api\/auth\/skjold\/start/);
  assert.equal((await call(login, '/api/kv', tunnel())).code, 401);
});

test('eieren logges inn og slipper inn med informasjonskapselen', async () => {
  const login = ny('sub_eier');
  const s = await call(login, '/api/auth/skjold/start?til=/', tunnel());
  assert.match(s.h.Location, /^https:\/\/hjem\.skjold-lab\.com\/oauth\/authorize\?/);
  const state = new URL(s.h.Location).searchParams.get('state');
  const flyt = s.h['Set-Cookie'].split(';')[0];
  const cb = await call(login, '/api/auth/skjold/callback?code=c&state=' + state, tunnel({ cookie: flyt }));
  assert.equal(cb.code, 302);
  const okt = cb.h['Set-Cookie'][0].split(';')[0];
  assert.equal((await call(login, '/', tunnel({ cookie: okt }))).done, false);
  assert.equal((await call(login, '/', tunnel({ cookie: okt.slice(0, -2) + 'xx' }))).code, 302);
});

test('universell passkey: login_hint=passkey bare med passkey=1, og videresendingen ber om den', async () => {
  const login = ny('sub_eier');
  const hint = async p => new URL((await call(login, p, tunnel())).h.Location).searchParams.get('login_hint');
  assert.equal(await hint('/api/auth/skjold/start?passkey=1&til=/'), 'passkey');
  assert.equal(await hint('/api/auth/skjold/start?til=/'), null);
  const r = await call(login, '/side', tunnel());
  assert.equal(r.h.Location, '/api/auth/skjold/start?passkey=1&til=%2Fside');
});

test('andre kontoer får ikke tilgang', async () => {
  const login = ny('sub_fremmed');
  const s = await call(login, '/api/auth/skjold/start', tunnel());
  const state = new URL(s.h.Location).searchParams.get('state');
  const cb = await call(login, '/api/auth/skjold/callback?code=c&state=' + state, tunnel({ cookie: s.h['Set-Cookie'].split(';')[0] }));
  assert.equal(cb.code, 403);
});

test('til=//vert sender ikke brukeren til en annen side etter innloggingen', async () => {
  const login = ny('sub_eier');
  const s = await call(login, '/api/auth/skjold/start?til=//ond.example/x', tunnel());
  const flyt = s.h['Set-Cookie'].split(';')[0].split('=').slice(1).join('=');
  const data = JSON.parse(Buffer.from(flyt.split('.')[0], 'base64url').toString());
  assert.equal(data.back, '/');
});

// ── Hjemmenettet: alle med en Skjold-konto kan logge inn og få egne sider ──
const lanCloud = (adresser = []) => ({ ...cloud, leggTilAdresse: async o => (adresser.push(o), true) });
const lanLogin = (sub, opts = {}) => createLogin({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'stack-')), cloud: opts.cloud || lanCloud(), fetchImpl: fakeFetch(sub), ...opts });

test('hjemmenettet: innlogging fra adressen Stack ble åpnet med, uten Secure på http', async () => {
  const adresser = [], login = lanLogin('sub_rune', { cloud: lanCloud(adresser) });
  const s = await call(login, '/api/auth/skjold/start?til=/', { host: '192.168.1.20:7575' });
  assert.equal(s.code, 302);
  assert.deepEqual(adresser, ['http://192.168.1.20:7575']);
  assert.equal(new URL(s.h.Location).searchParams.get('redirect_uri'), 'http://192.168.1.20:7575/api/auth/skjold/callback');
  assert.doesNotMatch(s.h['Set-Cookie'], /Secure/);
  const state = new URL(s.h.Location).searchParams.get('state');
  const cb = await call(login, '/api/auth/skjold/callback?code=c&state=' + state, { host: '192.168.1.20:7575', cookie: s.h['Set-Cookie'].split(';')[0] });
  assert.equal(cb.code, 302, 'kontoen trenger ikke være medlem i Skjold Cloud på hjemmenettet');
  const okt = cb.h['Set-Cookie'][0].split(';')[0];
  assert.equal(login.session({ headers: { cookie: okt } }).sub, 'sub_rune');
});

test('hjemmenettet: offentlig Host-felt gir ingen innlogging', async () => {
  const adresser = [], login = lanLogin('sub_rune', { cloud: lanCloud(adresser) });
  const s = await call(login, '/api/auth/skjold/start', { host: 'ond.example' });
  assert.equal(s.code, 400); assert.deepEqual(adresser, []);
});

test('hjemmenettet: eieren kan kreve innlogging', async () => {
  const login = lanLogin('sub_eier', { krevLan: () => true });
  const r = await call(login, '/', { host: '192.168.1.20:7575' });
  assert.equal(r.code, 302); assert.match(r.h.Location, /^\/api\/auth\/skjold\/start/);
  assert.equal((await call(login, '/api/kv', { host: '192.168.1.20:7575' })).code, 401);
  assert.equal((await call(lanLogin('sub_eier'), '/', { host: '192.168.1.20:7575' })).done, false);
});
