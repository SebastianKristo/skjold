// Modulen skjold-tjenestetoken: signatur, aud, utløp, scope og feil nøkkel. Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { lagSjekker, lagHenter, fraHeader } = require('../skjold-tjenestetoken');

const ISS = 'https://hjem.eksempel.no';
const nøkkel = (kid) => { const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); return { kid, priv: privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' } } };
const K1 = nøkkel('k1'), FREMMED = nøkkel('k1');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function lag(claims = {}, k = K1, h = {}) {
  const t = Math.floor(Date.now() / 1000);
  const c = { iss: ISS, aud: 'skjold-server:srv_musikk', sub: 'skjold-server:srv_backup', typ: 'skjold-tjeneste', kind_fra: 'skjold-backup', konto: 'konto1', scope: 'backup.les', iat: t, exp: t + 300, ...claims };
  const data = b64({ alg: 'ES256', typ: 'JWT', kid: k.kid, ...h }) + '.' + b64(c);
  return data + '.' + crypto.sign('sha256', Buffer.from(data), { key: k.priv, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
function falskFetch(keys = [K1.jwk]) {
  const f = async (url) => { f.kall.push(url); return { ok: true, status: 200, json: async () => ({ keys }) } };
  f.kall = []; return f;
}
const sjekker = (o = {}) => lagSjekker({ issuer: ISS, serverId: () => 'srv_musikk', fetch: falskFetch(), ...o });

test('gyldig token godtas, og JWKS mellomlagres', async () => {
  const f = falskFetch(), s = sjekker({ fetch: f });
  const r = await s.sjekk(lag(), { scope: ['backup.les', 'musikk.klynge'] });
  assert.strictEqual(r.ok, true, r.feil);
  assert.strictEqual(r.fra, 'srv_backup'); assert.strictEqual(r.kind, 'skjold-backup'); assert.strictEqual(r.scope, 'backup.les');
  assert.strictEqual((await s.sjekk(lag())).ok, true);
  assert.deepStrictEqual(f.kall, [ISS + '/.well-known/jwks.json']);
});

test('feil nøkkel (samme kid) og endret innhold avvises', async () => {
  assert.strictEqual((await sjekker().sjekk(lag({}, FREMMED))).feil, 'feil signatur');
  const [h, , sig] = lag().split('.');
  assert.strictEqual((await sjekker().sjekk(h + '.' + b64({ aud: 'skjold-server:srv_musikk', scope: 'musikk.klynge' }) + '.' + sig)).ok, false);
  assert.strictEqual((await sjekker().sjekk(lag({}, K1, { alg: 'none' }))).ok, false);
  assert.strictEqual((await sjekker().sjekk('tull')).ok, false);
});

test('aud må være denne serveren', async () => {
  const r = await sjekker().sjekk(lag({ aud: 'skjold-server:srv_drive' }));
  assert.strictEqual(r.ok, false); assert.match(r.feil, /annen server/);
  assert.strictEqual((await sjekker({ serverId: '' }).sjekk(lag())).ok, false);   // ikke koblet
  assert.strictEqual((await sjekker({ serverId: ['srv_x', 'srv_musikk'] }).sjekk(lag())).ok, true);
});

test('utløpt token, for lang levetid og feil utsteder eller type avvises', async () => {
  const t = Math.floor(Date.now() / 1000);
  assert.match((await sjekker().sjekk(lag({ iat: t - 1000, exp: t - 700 }))).feil, /utløpt/);
  assert.match((await sjekker().sjekk(lag({ exp: t + 3600 }))).feil, /levetid/);
  assert.match((await sjekker().sjekk(lag({ iss: 'https://ond.eksempel.no' }))).feil, /utsteder/);
  assert.match((await sjekker().sjekk(lag({ typ: 'at' }))).feil, /tjenestetoken/);
  // Litt skjev klokke er greit
  assert.strictEqual((await sjekker().sjekk(lag({ iat: t + 20, exp: t + 320 }))).ok, true);
});

test('scope og konto', async () => {
  assert.match((await sjekker().sjekk(lag({ scope: 'drive.snarvei' }), { scope: 'backup.les' })).feil, /scope/);
  assert.strictEqual((await sjekker({ konto: 'konto1' }).sjekk(lag())).ok, true);
  assert.match((await sjekker({ konto: 'konto2' }).sjekk(lag())).feil, /annen konto/);
});

test('ukjent kid henter JWKS på nytt (høyst hvert 30. s)', async () => {
  const K2 = nøkkel('k2'); const f = falskFetch(); let tid = Date.now(); const s = sjekker({ fetch: f, now: () => tid });
  assert.strictEqual((await s.sjekk(lag())).ok, true);
  f.kall.length = 0;
  assert.strictEqual((await s.sjekk(lag({}, K2))).feil, 'ukjent nøkkel');
  assert.strictEqual(f.kall.length, 0);   // nettopp hentet
  tid += 31e3;
  assert.strictEqual((await s.sjekk(lag({}, K2))).feil, 'ukjent nøkkel');
  assert.strictEqual((await s.sjekk(lag({}, K2))).feil, 'ukjent nøkkel');
  assert.strictEqual(f.kall.length, 1);
});

test('fraHeader og henteren gjenbruker tokenet', async () => {
  assert.strictEqual(fraHeader({ headers: { authorization: 'Bearer a.b.c' } }), 'a.b.c');
  assert.strictEqual(fraHeader({ headers: { authorization: 'Basic abc' } }), '');
  const kall = [];
  const f = async (url, o) => { kall.push({ url, o }); return { status: 200, json: async () => ({ token: 'x.y.z', expires_in: 300, til: { server_id: 'srv_musikk' } }) } };
  const h = lagHenter({ cloudUrl: ISS + '/', serverId: 'srv_backup', serverSecret: 'sks_test', fetch: f });
  assert.strictEqual((await h.hent('srv_musikk', 'backup.les')).token, 'x.y.z');
  await h.hent('srv_musikk', 'backup.les');
  assert.strictEqual(kall.length, 1);
  assert.strictEqual(kall[0].url, ISS + '/api/cloud/servers/srv_backup/tjenestetoken');
  assert.strictEqual(kall[0].o.headers.authorization, 'Basic ' + Buffer.from('srv_backup:sks_test').toString('base64'));
  const nei = lagHenter({ cloudUrl: ISS, serverId: 'srv_backup', serverSecret: 's', fetch: async () => ({ status: 403, json: async () => ({ error: 'invalid_scope' }) }) });
  await assert.rejects(nei.hent('srv_drive', 'drive.snarvei'), /invalid_scope/);
});
