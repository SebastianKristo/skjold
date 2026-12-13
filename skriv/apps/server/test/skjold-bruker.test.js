import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { verifyJwt } from '../src/skjold-auth.js';

// «Logg inn med Skjold» og medlemssynk mot en falsk Skjold Cloud og en falsk OIDC-utsteder på localhost.
const wait = ms => new Promise(r => setTimeout(r, ms));
const SECRET = 'srv-hemmelig', CLIENT = 'klient-skriv', CLIENT_SECRET = 'klient-hemmelig';
const HOST = '192.168.1.20:8080', CB = 'http://' + HOST + '/api/auth/skjold/callback';
const pic = (sub, v = 1) => 'https://hjem.skjold-lab.com/oauth/bilde/' + sub + '?v=' + v;
const OWNER = { sub: 'u-eier', email: 'eier@eksempel.no', name: 'Eva Eier', picture: pic('u-eier') };

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
const jwt = claims => {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'k1' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return h + '.' + p + '.' + sign('sha256', Buffer.from(h + '.' + p), privateKey).toString('base64url');
};

let fake, fakeUrl;
const st = { members: [], codes: new Map(), reports: [], polls: [], tokenCalls: 0 };
const basic = 'Basic ' + Buffer.from('srv_1:' + SECRET).toString('base64');
async function startFake() {
  fake = Fastify();
  fake.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body))));
  // Skjold Cloud
  fake.post('/api/cloud/pair/start', async req => {
    st.startBody = req.body;
    return { device_code: 'dev-1', user_code: 'ABCD-EFGH', verification_uri: fakeUrl + '/koble', expires_in: 600, interval: 1 };
  });
  fake.post('/api/cloud/pair/poll', async () => ({
    server_id: 'srv_1', server_secret: SECRET,
    oidc: { issuer: fakeUrl, client_id: CLIENT, client_secret: CLIENT_SECRET },
    account: OWNER,
    remote: { enabled: true, hostname: 'skriv-hjem.skjold-lab.com', url: 'https://skriv-hjem.skjold-lab.com', tunnel_token: 'tt' }
  }));
  const authed = (req, reply) => { if (req.headers.authorization !== basic) { reply.code(401).send({ error: 'invalid_client' }); return false } return true };
  fake.get('/api/cloud/servers/:id/members', async (req, reply) => { if (!authed(req, reply)) return; st.memberCalls = (st.memberCalls || 0) + 1; return st.members });
  fake.put('/api/cloud/servers/:id', async (req, reply) => { if (!authed(req, reply)) return; st.reports.push(req.body); return { ok: true } });
  // OIDC-utsteder
  fake.get('/.well-known/openid-configuration', async () => ({
    issuer: fakeUrl, authorization_endpoint: fakeUrl + '/oauth/authorize', token_endpoint: fakeUrl + '/oauth/token',
    jwks_uri: fakeUrl + '/oauth/jwks', userinfo_endpoint: fakeUrl + '/oauth/userinfo', token_endpoint_auth_methods_supported: ['client_secret_basic']
  }));
  fake.get('/oauth/jwks', async () => ({ keys: [jwk] }));
  fake.post('/oauth/token', async (req, reply) => {
    st.tokenCalls++;
    const b = req.body;
    if (req.headers.authorization !== 'Basic ' + Buffer.from(CLIENT + ':' + CLIENT_SECRET).toString('base64')) return reply.code(401).send({ error: 'invalid_client' });
    const c = st.codes.get(b.code);
    st.codes.delete(b.code);
    if (!c || b.grant_type !== 'authorization_code' || b.redirect_uri !== c.redirectUri) return reply.code(400).send({ error: 'invalid_grant' });
    // PKCE S256
    if (createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) return reply.code(400).send({ error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    return { access_token: 'at', token_type: 'Bearer', id_token: jwt({ iss: fakeUrl, aud: CLIENT, iat: now, exp: now + 300, nonce: c.nonce, ...c.claims }) };
  });
  await fake.listen({ port: 0, host: '127.0.0.1' });
  fakeUrl = 'http://127.0.0.1:' + fake.server.address().port;
}

let app, dir, adminTok;
const cookieOf = res => (String(res.headers['set-cookie'] || '').match(/kobling=([a-f0-9]+)/) || [])[1] || '';
const asCookie = (t, method, url, payload) => app.inject({ method, url, payload, headers: { cookie: 'kobling=' + t, host: HOST } });
const me = async t => (await asCookie(t, 'GET', '/api/me')).json().user;
const passLogin = async (email, password) => (await app.inject({ method: 'POST', url: '/api/login', payload: { email, password } })).json();
const admin = (method, url, payload) => app.inject({ method, url, payload, headers: { authorization: 'Bearer ' + adminTok, host: HOST } });

// Nettleseren: start → Skjold (falsk: lager kode for claims) → tilbakekall. Gir svaret fra tilbakekallet.
async function skjoldLogin(claims, { mode = 'login', cookie = '', tamperState = false, returnTo = '', query = '' } = {}) {
  const start = await app.inject({ method: 'GET', url: '/api/auth/skjold/start' + (query || (mode === 'link' ? '?mode=link' : returnTo ? '?return_to=' + encodeURIComponent(returnTo) : '')), headers: { host: HOST, ...(cookie ? { cookie: 'kobling=' + cookie } : {}) } });
  assert.equal(start.statusCode, 302);
  const loc = new URL(start.headers.location, 'http://' + HOST);
  if (loc.searchParams.get('skjold_feil')) return { start, error: loc.searchParams.get('skjold_feil') };
  const q = loc.searchParams;
  assert.equal(loc.origin + loc.pathname, fakeUrl + '/oauth/authorize');
  assert.equal(q.get('response_type'), 'code');
  assert.equal(q.get('client_id'), CLIENT);
  assert.equal(q.get('scope'), 'openid profile email');
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.equal(q.get('redirect_uri'), CB);
  assert.ok(q.get('state') && q.get('nonce'));
  const code = randomBytes(8).toString('hex');
  st.codes.set(code, { claims, nonce: q.get('nonce'), challenge: q.get('code_challenge'), redirectUri: q.get('redirect_uri') });
  const state = tamperState ? 'feil-state' : q.get('state');
  const cb = await app.inject({ method: 'GET', url: '/api/auth/skjold/callback?code=' + code + '&state=' + encodeURIComponent(state), headers: { host: HOST, ...(cookie ? { cookie: 'kobling=' + cookie } : {}) } });
  assert.equal(cb.statusCode, 302);
  const back = new URL(cb.headers.location, 'http://' + HOST);
  return { cb, token: cookieOf(cb), error: back.searchParams.get('skjold_feil') || '', location: cb.headers.location };
}
const userByEmail = e => app.db.prepare('SELECT * FROM users WHERE email = ?').get(e);

before(async () => {
  await startFake();
  dir = mkdtempSync(join(tmpdir(), 'kobling-skjold-'));
  const cfg = loadConfig({ KOBLING_DATA: dir, KOBLING_ADMIN_EMAIL: 'admin@test.no', KOBLING_ADMIN_PASSWORD: 'hemmelig', SMTP_HOST: '', SKJOLD_CLOUD_URL: fakeUrl, KOBLING_PUBLIC_URL: '', SKJOLD_CLOUD_KEY: '' });
  app = await buildApp(cfg, { background: false, cloudOpts: { spawnImpl: () => ({ on() {}, stdout: { on() {} }, stderr: { on() {} }, kill() {} }), bin: '/usr/local/bin/cloudflared', pollMs: 20 } });
  adminTok = (await passLogin('admin@test.no', 'hemmelig')).token;
  // Lokale kontoer fra før Skjold
  await admin('POST', '/api/admin/users', { email: 'emil@eksempel.no', name: 'Emil lokal', password: 'passord123' });
  await admin('POST', '/api/admin/users', { email: 'lokal@eksempel.no', name: 'Lena Lokal', password: 'passord123' });
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); await fake.close() });

test('id_token: signaturen sjekkes', () => {
  const t = jwt({ sub: 'x' });
  assert.equal(verifyJwt(t, { keys: [jwk] }).sub, 'x');
  const bad = t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  assert.throws(() => verifyJwt(bad, { keys: [jwk] }), /Signaturen/);
});

test('uten Skjold Cloud: ingen «Logg inn med Skjold»', async () => {
  assert.equal((await app.inject({ method: 'GET', url: '/api/auth/skjold/status' })).json().enabled, false);
  const r = await skjoldLogin({ sub: 'u1', email: 'a@eksempel.no' });
  assert.match(r.error, /ikke koblet/);
});

test('kobling: redirect_uris sendes, og medlemmene synkes – eieren blir administrator', async () => {
  st.members = [
    { ...OWNER, role: 'owner' },
    { sub: 'u-mia', email: 'mia@eksempel.no', name: 'Mia Medlem', picture: pic('u-mia'), role: 'member' }
  ];
  const r = await admin('POST', '/api/admin/cloud/pair', { name: 'Skriv hjemme' });
  assert.equal(r.statusCode, 200);
  assert.ok(st.startBody.redirect_uris.includes(CB), 'den lokale adressen skal ha tilbakekall');
  for (let i = 0; i < 100 && !userByEmail('mia@eksempel.no'); i++) await wait(20);
  assert.equal((await app.inject({ method: 'GET', url: '/api/auth/skjold/status' })).json().enabled, true);
  const eier = userByEmail('eier@eksempel.no'), mia = userByEmail('mia@eksempel.no');
  assert.equal(eier.role, 'admin');
  assert.equal(eier.skjold_sub, 'u-eier');
  assert.equal(eier.avatar, pic('u-eier'));
  assert.equal(mia.role, 'user');
  assert.equal(mia.name, 'Mia Medlem');
  // PUT til Skjold Cloud har tilbakekall på Skjold-adressen og den lokale adressen
  await app.cloud.report();
  const rep = st.reports.at(-1);
  assert.ok(rep.redirect_uris.includes('https://skriv-hjem.skjold-lab.com/api/auth/skjold/callback'));
  assert.ok(rep.redirect_uris.includes(CB));
});

test('innlogging kobler på e-post, og ringen vises bare i Skjold-økter', async () => {
  const r = await skjoldLogin({ sub: 'u-emil', email: 'emil@eksempel.no', email_verified: true, name: 'Emil Skjold', picture: pic('u-emil') });
  assert.equal(r.error, '');
  assert.equal(r.location, '/');
  assert.ok(r.token);
  const u = await me(r.token);
  assert.equal(u.email, 'emil@eksempel.no');
  assert.equal(u.name, 'Emil Skjold');
  assert.equal(u.picture, pic('u-emil'));
  assert.deepEqual({ skjold: u.skjold, skjold_session: u.skjold_session, ring: u.ring }, { skjold: true, skjold_session: true, ring: true });
  assert.equal(userByEmail('emil@eksempel.no').skjold_sub, 'u-emil');
  // Samme bruker med passord: Skjold-konto, men ikke Skjold-økt, så ingen ring
  const p = await passLogin('emil@eksempel.no', 'passord123');
  assert.deepEqual({ skjold: p.user.skjold, ring: p.user.ring }, { skjold: true, ring: false });
  assert.equal((await me(p.token)).ring, false);
  // Lokal konto uten Skjold: ingen ring
  const l = await passLogin('lokal@eksempel.no', 'passord123');
  assert.deepEqual({ skjold: l.user.skjold, ring: l.user.ring }, { skjold: false, ring: false });
  // Neste innlogging finner brukeren på sub, selv med ny e-post i Skjold
  const again = await skjoldLogin({ sub: 'u-emil', email: 'emil.ny@eksempel.no', name: 'Emil Skjold' });
  assert.equal((await me(again.token)).id, u.id);
});

test('navn og bilde oppdateres ved innlogging og medlemssynk, men eget bilde beholdes', async () => {
  const r = await skjoldLogin({ sub: 'u-mia', email: 'mia@eksempel.no', name: 'Mia Ny', picture: pic('u-mia', 2) });
  let u = await me(r.token);
  assert.equal(u.name, 'Mia Ny');
  assert.equal(u.picture, pic('u-mia', 2));
  // Medlemssynk med nytt navn og bilde
  st.members[1] = { ...st.members[1], name: 'Mia Synket', picture: pic('u-mia', 3) };
  assert.equal((await admin('POST', '/api/admin/users/skjold-sync')).json().ok, true);
  u = await me(r.token);
  assert.equal(u.name, 'Mia Synket');
  assert.equal(u.picture, pic('u-mia', 3));
  // Eget bilde lokalt etter siste synk: beholdes ved neste synk med samme bilde i Skjold
  const own = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal((await asCookie(r.token, 'PUT', '/api/me', { avatar: own })).statusCode, 200);
  await admin('POST', '/api/admin/users/skjold-sync');
  assert.equal((await me(r.token)).picture, own);
  // Nytt bilde i Skjold vinner
  st.members[1] = { ...st.members[1], picture: pic('u-mia', 4) };
  await admin('POST', '/api/admin/users/skjold-sync');
  assert.equal((await me(r.token)).picture, pic('u-mia', 4));
  // Bildet vises også i delingslisten
  const docId = (await asCookie(r.token, 'POST', '/api/docs', { doc: { title: 'Mias rapport' } })).json().id;
  const people = (await asCookie(r.token, 'GET', `/api/docs/${docId}/people`)).json().people;
  assert.deepEqual({ picture: people[0].picture, skjold: people[0].skjold }, { picture: pic('u-mia', 4), skjold: true });
});

test('en fremmed avvises, et nytt medlem får konto ved innlogging', async () => {
  const before = app.db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const r = await skjoldLogin({ sub: 'u-fremmed', email: 'fremmed@eksempel.no', name: 'Fremmed' });
  assert.match(r.error, /ikke tilgang/);
  assert.equal(r.token, '');
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM users').get().n, before);
  // Lagt til i Skjold Cloud etter siste synk: får konto straks
  st.members.push({ sub: 'u-ny', email: 'ny@eksempel.no', name: 'Nora Ny', picture: pic('u-ny'), role: 'member' });
  const n = await skjoldLogin({ sub: 'u-ny', email: 'ny@eksempel.no', name: 'Nora Ny', picture: pic('u-ny') });
  assert.equal(n.error, '');
  const u = await me(n.token);
  assert.equal(u.name, 'Nora Ny');
  assert.equal(u.role, 'user');
  assert.equal(u.ring, true);
});

test('eieren som logger inn med Skjold er administrator med ring', async () => {
  const r = await skjoldLogin({ sub: 'u-eier', email: 'eier@eksempel.no', name: 'Eva Eier', picture: pic('u-eier') });
  const u = await me(r.token);
  assert.equal(u.role, 'admin');
  assert.equal(u.ring, true);
});

test('ugyldig state avvises', async () => {
  const r = await skjoldLogin({ sub: 'u-eier', email: 'eier@eksempel.no' }, { tamperState: true });
  assert.match(r.error, /utløpt eller ugyldig/);
  assert.equal(r.token, '');
});

test('«Koble til Skjold-konto» på en lokal konto', async () => {
  // Uten innlogging går det ikke
  const no = await skjoldLogin({ sub: 'u-lena' }, { mode: 'link' });
  assert.match(no.error, /Logg inn/);
  const l = await passLogin('lokal@eksempel.no', 'passord123');
  assert.equal(l.user.ring, false);
  const r = await skjoldLogin({ sub: 'u-lena', email: 'lena@skjold.eksempel.no', name: 'Lena Skjold', picture: pic('u-lena') }, { mode: 'link', cookie: l.token });
  assert.equal(r.error, '');
  assert.equal(r.location, '/?skjold=koblet');
  const u = await me(r.token);
  assert.equal(u.email, 'lokal@eksempel.no', 'e-posten på kontoen endres ikke');
  assert.deepEqual({ skjold: u.skjold, ring: u.ring, picture: u.picture }, { skjold: true, ring: true, picture: pic('u-lena') });
  assert.equal(userByEmail('lokal@eksempel.no').skjold_sub, 'u-lena');
  // Den gamle økten er erstattet
  assert.equal((await asCookie(l.token, 'GET', '/api/me')).statusCode, 401);
  // En Skjold-konto kan bare høre til én bruker
  const e = await passLogin('emil@eksempel.no', 'passord123');
  const dup = await skjoldLogin({ sub: 'u-lena', email: 'x@eksempel.no' }, { mode: 'link', cookie: e.token });
  assert.match(dup.error, /allerede koblet/);
});

test('universell passkey: login_hint=passkey bare med passkey=1, og ikke ved kobling', async () => {
  const hint = async (url, cookie = '') => {
    const r = await app.inject({ method: 'GET', url, headers: { host: HOST, ...(cookie ? { cookie: 'kobling=' + cookie } : {}) } });
    assert.equal(r.statusCode, 302);
    return new URL(r.headers.location, 'http://' + HOST).searchParams.get('login_hint');
  };
  assert.equal(await hint('/api/auth/skjold/start?passkey=1'), 'passkey');
  assert.equal(await hint('/api/auth/skjold/start?passkey=1&return_to=%2F%3Fdoc%3Dabc'), 'passkey');
  assert.equal(await hint('/api/auth/skjold/start'), null);
  const l = await passLogin('lokal@eksempel.no', 'passord123');
  assert.equal(await hint('/api/auth/skjold/start?mode=link&passkey=1', l.token), null);
});

test('dyplenke gjennom innloggingen: return_to tas med, men bare relative adresser', async () => {
  const r = await skjoldLogin({ sub: 'u-emil', email: 'emil@eksempel.no' }, { returnTo: '/?doc=abc-123' });
  assert.equal(r.location, '/?doc=abc-123');
  const ny = await skjoldLogin({ sub: 'u-emil', email: 'emil@eksempel.no' }, { returnTo: '/?ny=1&tittel=Rapport&drive=https%3A%2F%2Fdrive.eksempel.no' });
  assert.equal(ny.location, '/?ny=1&tittel=Rapport&drive=https%3A%2F%2Fdrive.eksempel.no');
  for (const ond of ['//ond.example/', 'https://ond.example/', '/\\ond.example', '/\r\nSet-Cookie: x=1']) {
    assert.equal((await skjoldLogin({ sub: 'u-emil', email: 'emil@eksempel.no' }, { returnTo: ond })).location, '/');
  }
});

test('appen: engangskode til skjoldskriv://, som bare kan løses inn med riktig verifier og én gang', async () => {
  const verifier = randomBytes(32).toString('base64url');
  const utfordring = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  const r = await skjoldLogin({ sub: 'u-emil', email: 'emil@eksempel.no' }, { query: `?app=1&passkey=1&state=${state}&utfordring=${utfordring}` });
  const back = new URL(r.location);
  assert.equal(back.protocol + '//' + back.host + back.pathname, 'skjoldskriv://innlogget');
  assert.equal(back.searchParams.get('state'), state);
  assert.equal(r.token, '', 'ingen cookie i app-flyten');
  const kode = back.searchParams.get('kode');
  const innlos = body => app.inject({ method: 'POST', url: '/api/auth/skjold/innlos', payload: body });
  assert.equal((await innlos({ kode, verifier: 'feil' + verifier })).statusCode, 400);
  const ok = await innlos({ kode, verifier });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().user.email, 'emil@eksempel.no');
  const me = await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: 'Bearer ' + ok.json().token } });
  assert.equal(me.statusCode, 200);
  assert.equal((await innlos({ kode, verifier })).statusCode, 400, 'koden kan bare brukes én gang');
  const mangler = await app.inject({ method: 'GET', url: '/api/auth/skjold/start?app=1&state=kort', headers: { host: HOST } });
  assert.equal(mangler.statusCode, 400);
});

test('brukerlisten for admin viser bilde og Skjold', async () => {
  const list = (await admin('GET', '/api/admin/users')).json();
  const mia = list.find(u => u.email === 'mia@eksempel.no'), adm = list.find(u => u.email === 'admin@test.no');
  assert.equal(mia.skjold, true);
  assert.equal(mia.picture, pic('u-mia', 4));
  assert.equal(adm.skjold, false);
  assert.ok(!JSON.stringify(list).includes(CLIENT_SECRET));
});
