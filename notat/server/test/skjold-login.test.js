// Tester for «Logg inn med Skjold» (OIDC fra koblingssvaret), med en falsk innloggingstjeneste.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createCollab } from '../collab.js';

let idp, issuer, lastToken = null;
const nonces = new Map();   // code -> nonce
const ekstraClaims = new Map();   // e-post -> claims i tillegg (barn, sid …)
before(async () => {
  idp = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      const j = x => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
      if (req.url === '/.well-known/openid-configuration') return j({ authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token' });
      if (req.url === '/token') {
        const p = new URLSearchParams(body); lastToken = Object.fromEntries(p);
        const [email, nonce] = nonces.get(p.get('code'));
        const claims = { iss: issuer, aud: 'klient', sub: 'skjold-' + email, email, name: 'Navn', picture: 'https://bilde.eksempel.no/a.png', nonce, ...ekstraClaims.get(email) };
        return j({ id_token: ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.'), access_token: 'at' });
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise(ok => idp.listen(0, '127.0.0.1', ok));
  issuer = `http://127.0.0.1:${idp.address().port}`;
});
after(() => new Promise(ok => idp.close(ok)));

function setup({ oidc = true, ssoRole, settings = {} } = {}) {
  const users = [{ id: 1, email: 'eier@eksempel.no' }, { id: 2, email: 'venn@eksempel.no' }], sessions = [], updates = [];
  const db = {
    async query(sql, p = []) {
      if (sql.startsWith('SELECT id, email FROM users WHERE skjold_sub=$1')) return { rows: users.filter(u => u.skjold_sub === p[0]) };
      if (sql.startsWith('SELECT id, email, name, picture, role, skjold_sub FROM users WHERE id=$1')) return { rows: users.filter(u => u.id === p[0]) };
      if (sql.startsWith('SELECT via FROM sessions WHERE token=$1')) return { rows: sessions.filter(x => x[0] === p[0] && x[1] === p[1]).map(x => ({ via: x[3] ?? null })) };
      if (sql.startsWith('SELECT id, email FROM users WHERE email=$1')) return { rows: users.filter(u => u.email === p[0]) };
      if (sql.startsWith('INSERT INTO users')) { const u = { id: users.length + 1, email: p[0], role: p[2] }; users.push(u); return { rows: [u] }; }
      if (sql.startsWith("UPDATE users SET role='admin'")) { users.find(u => u.id === p[0]).role = 'admin'; return { rows: [] }; }
      if (sql.startsWith('UPDATE users SET skjold_sub')) { updates.push(p); const u = users.find(x => x.id === p[0]); Object.assign(u, { skjold_sub: p[1], name: p[2] ?? u.name, picture: p[3] ?? u.picture }); return { rows: [] }; }
      if (sql.startsWith('UPDATE users SET skjold_claims')) { users.find(x => x.id === p[0]).claims = JSON.parse(p[1]); return { rows: [] }; }
      if (sql.startsWith("UPDATE users SET role='member'")) { const u = users.find(x => x.id === p[0]); if (u.role === 'admin') u.role = 'member'; return { rows: [] }; }
      if (sql.startsWith('INSERT INTO sessions')) { sessions.push(p); return { rows: [] }; }
      throw new Error('Uventet SQL: ' + sql);
    }
  };
  const skjold = { oidc: () => oidc ? { issuer, client_id: 'klient', client_secret: 'hemmelig' } : null, publicUrl: () => 'https://notat.eksempel.no', isMember: async e => e === 'ny@eksempel.no' };
  const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const c = createCollab({ db, send, ...(ssoRole ? { ssoRole } : {}), readJson: async req => req.body || {}, audit: () => {}, isAdmin: async () => false, settings, saveWs: async () => {}, workspace: async () => ({}), FILES: '/tmp', cors: {}, hash: s => 'h:' + s, skjold, publicBase: () => 'http://lokal' });
  return { c, users, sessions, updates };
}
// Kaller en rute. cookies er nettleserens informasjonskapsler (Map), og oppdateres med Set-Cookie fra svaret.
const call = async (h, url, { uid = null, token = '', host = 'notat.lokal', proto = '', cookies = null, body } = {}) => {
  const res = { code: 0, headers: {}, body: '', writeHead(c, hd) { this.code = c; Object.assign(this.headers, hd); }, end(b = '') { this.body = String(b); } };
  const headers = { host, 'user-agent': 'test', ...(proto ? { 'x-forwarded-proto': proto } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}),
    ...(cookies?.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) };
  await h({ url, headers, body }, res, uid);
  const sc = res.headers['Set-Cookie'];
  if (cookies && sc) { const kv = sc.split(';')[0], i = kv.indexOf('='); if (/Max-Age=0\b/.test(sc)) cookies.delete(kv.slice(0, i)); else cookies.set(kv.slice(0, i), kv.slice(i + 1)); }
  return res;
};
const OFFENTLIG = { host: 'notat.eksempel.no', proto: 'https' };   // adressen innloggingstjenesten går tilbake til
const sti = u => { const x = new URL(u, 'https://notat.eksempel.no'); return x.pathname + x.search; };
const rute = (c, metode, u) => c.routes[`${metode} ${new URL(u, 'http://x').pathname}`];
// Klientens hemmelighet (verifier) og hashen som står i start-adressen (challenge).
const pkce = () => { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; };

// Én nettleser gjennom start (og et eventuelt hopp til den offentlige adressen), innloggingstjenesten og callback.
async function gjennom(c, url, email, { jar = new Map(), fra = OFFENTLIG } = {}) {
  let start = await call(rute(c, 'GET', url), sti(url), { ...fra, cookies: jar });
  if (start.code === 302 && start.headers.Location.startsWith('https://notat.eksempel.no/')) start = await call(rute(c, 'GET', start.headers.Location), sti(start.headers.Location), { ...OFFENTLIG, cookies: jar });
  if (start.code !== 302) return { start, jar };
  const loc = new URL(start.headers.Location);
  assert.equal(loc.origin + loc.pathname, issuer + '/auth');
  const state = loc.searchParams.get('state'), code = 'kode-' + crypto.randomBytes(6).toString('hex');
  nonces.set(code, [email, loc.searchParams.get('nonce')]);
  const cbUrl = `${new URL(loc.searchParams.get('redirect_uri')).pathname}?state=${state}&code=${code}`;
  const cb = await call(rute(c, 'GET', cbUrl), cbUrl, { ...OFFENTLIG, cookies: jar });
  return { start, loc, state, cb, jar, cbUrl };
}
// Engangskoden fra svaret: omdirigering til web-appen, eller knappen tilbake til appen.
const kodeFra = cb => {
  if (cb.code === 302) return new URL(cb.headers.Location).searchParams.get('kode') || new URL(cb.headers.Location).searchParams.get('skjold_kode');
  const m = cb.body.match(/href="((?:skjoldnotat|http):\/\/[^"]*kode=[^"]*)"/);
  return m ? new URL(m[1].replace(/&amp;/g, '&')).searchParams.get('kode') : null;
};
const bytt = async (c, body) => { const r = await call(c.routes['POST /api/sso/token'], '/api/sso/token', { body }); return { code: r.code, j: JSON.parse(r.body) }; };

// Web-appen: «Logg inn med Skjold» fra start til token. Gir svaret fra callback og byttet.
async function login(c, email, state, { start = '/api/auth/skjold/start', ekstra = '' } = {}) {
  const k = pkce();
  const g = await gjennom(c, `${start}?state=${state}&challenge=${k.challenge}${ekstra}`, email);
  const kode = g.cb && kodeFra(g.cb);
  const svar = kode ? await bytt(c, { state, kode, verifier: k.verifier }) : null;
  return { ...g, kode, svar, ...k, res: g.cb };
}

test('ruter for Skjold-innlogging er offentlige', () => {
  const { c } = setup();
  for (const k of ['GET /api/auth/skjold/start', 'GET /api/auth/skjold/callback', 'POST /api/sso/token', 'GET /api/sso/ferdig']) assert.ok(c.publicKeys.includes(k), k);
});

test('sso/config viser Skjold når koblingen har oidc', async () => {
  assert.equal(JSON.parse((await call(setup().c.routes['GET /api/sso/config'], '/api/sso/config')).body).skjold, true);
  assert.equal(JSON.parse((await call(setup({ oidc: false }).c.routes['GET /api/sso/config'], '/api/sso/config')).body).skjold, false);
});

test('kobles til eksisterende bruker på e-post', async () => {
  const { c, users, sessions, updates } = setup();
  const r = await login(c, 'Venn@Eksempel.no', 'state-aaaaaaaaaaaaaaaa');
  assert.equal(r.cb.code, 302, r.cb.body);
  assert.equal(r.loc.searchParams.get('redirect_uri'), 'https://notat.eksempel.no/api/auth/skjold/callback');
  assert.equal(r.loc.searchParams.get('client_id'), 'klient');
  assert.equal(lastToken.redirect_uri, 'https://notat.eksempel.no/api/auth/skjold/callback');
  assert.equal(lastToken.client_secret, 'hemmelig');
  assert.equal(users.length, 2, 'ingen ny bruker');
  assert.deepEqual(updates[0], [2, 'skjold-Venn@Eksempel.no', 'Navn', 'https://bilde.eksempel.no/a.png']);
  assert.equal(r.svar.code, 200);
  assert.equal(r.svar.j.email, 'venn@eksempel.no');
  assert.equal(sessions[0][1], 2);
  assert.equal(sessions[0][0], r.svar.j.token);
});

test('nytt medlem fra Skjold Cloud får konto', async () => {
  const { c, users } = setup();
  const r = await login(c, 'ny@eksempel.no', 'state-bbbbbbbbbbbbbbbb');
  assert.equal(r.svar.code, 200);
  assert.equal(users.at(-1).email, 'ny@eksempel.no');
});

test('ukjent e-post som ikke er medlem avvises', async () => {
  const { c, users, sessions } = setup();
  const r = await login(c, 'fremmed@eksempel.no', 'state-cccccccccccccccc');
  assert.equal(r.kode, null);
  assert.match(r.cb.headers.Location, /\/api\/sso\/ferdig\?.*feil=/);
  assert.equal(users.length, 2); assert.equal(sessions.length, 0);
});

test('uten kobling er Skjold-innlogging av', async () => {
  const { c } = setup({ oidc: false });
  const res = await call(c.routes['GET /api/auth/skjold/start'], '/api/auth/skjold/start?state=state-dddddddddddddddd&challenge=' + pkce().challenge, OFFENTLIG);
  assert.equal(res.code, 400);
});

test('stille innlogging (prompt=none) kan ikke bestilles fra en lenke', async () => {
  const { c } = setup();
  const res = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=state-kkkkkkkkkkkkkkkk&prompt=none&challenge=${pkce().challenge}`, OFFENTLIG);
  assert.equal(res.code, 302);
  assert.equal(new URL(res.headers.Location).searchParams.get('prompt'), null);
  const login = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=state-llllllllllllllll&prompt=login&challenge=${pkce().challenge}`, OFFENTLIG);
  assert.equal(new URL(login.headers.Location).searchParams.get('prompt'), 'login');
});

// ---------- Sikkerhet: tokenet går bare til den som startet innloggingen ----------

test('angriper som kjenner state, men ikke har verifier eller kode, får ingenting', async () => {
  const { c, sessions } = setup();
  // Angriperen lager state og challenge, og sender start-adressen til offeret. Offeret logger inn i sin nettleser.
  const angriper = pkce(), state = 'state-angrep-aaaaaaaaaa';
  const offer = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${angriper.challenge}`, 'venn@eksempel.no');
  assert.equal(offer.cb.code, 302);
  // Koden går bare til offerets nettleser. Angriperen har state og sin egen verifier, men ikke koden.
  assert.equal((await bytt(c, { state, verifier: angriper.verifier })).code, 403);
  assert.equal((await bytt(c, { state, kode: 'gjetning', verifier: angriper.verifier })).code, 403);
  assert.equal((await bytt(c, { state })).code, 403);
  // Den gamle pollingen med bare state er stengt.
  const poll = await call(c.routes['GET /api/sso/poll'], '/api/sso/poll?state=' + state);
  assert.equal(poll.code, 410); assert.match(JSON.parse(poll.body).error, /Oppdater/);
  assert.equal(sessions.length, 0, 'ingen økt');
  // Etter fem feil er innloggingen brukt opp, også for den riktige koden.
  await bytt(c, { state }); await bytt(c, { state });
  assert.equal((await bytt(c, { state, kode: kodeFra(offer.cb), verifier: angriper.verifier })).code, 404);
  assert.equal(sessions.length, 0);
});

test('riktig kode men feil verifier gir ingenting', async () => {
  const { c, sessions } = setup();
  const r = await login(c, 'venn@eksempel.no', 'state-feilverifier-aaaa');
  sessions.length = 0;
  const k = pkce(), state = 'state-feilverifier-bbbb';
  const g = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${k.challenge}`, 'venn@eksempel.no');
  assert.equal((await bytt(c, { state, kode: kodeFra(g.cb), verifier: pkce().verifier })).code, 403);
  assert.equal(sessions.length, 0);
  assert.equal((await bytt(c, { state, kode: kodeFra(g.cb), verifier: k.verifier })).code, 200);
  assert.ok(r.svar.j.token);
});

test('riktig verifier og kode gir tokenet én gang', async () => {
  const { c, sessions } = setup();
  const r = await login(c, 'venn@eksempel.no', 'state-engang-aaaaaaaaaa');
  assert.equal(r.svar.code, 200); assert.match(r.svar.j.token, /^[0-9a-f]{64}$/);
  const igjen = await bytt(c, { state: r.state, kode: r.kode, verifier: r.verifier });
  assert.equal(igjen.code, 404);
  assert.equal(sessions.length, 1);
});

test('en videresendt adresse til innloggingstjenesten virker ikke i en annen nettleser', async () => {
  const { c, sessions } = setup();
  // Angriperen starter selv og sender adressen til innloggingstjenesten videre. Offerets nettleser har ikke informasjonskapselen.
  const k = pkce(), state = 'state-videresendt-aaaa';
  const start = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=${state}&challenge=${k.challenge}`, { ...OFFENTLIG, cookies: new Map() });
  const loc = new URL(start.headers.Location);
  nonces.set('kode-videre', ['venn@eksempel.no', loc.searchParams.get('nonce')]);
  const cb = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&code=kode-videre`, { ...OFFENTLIG, cookies: new Map() });
  assert.equal(cb.code, 400); assert.match(cb.body, /annen nettleser/);
  assert.equal(kodeFra(cb), null);
  assert.equal((await bytt(c, { state, verifier: k.verifier })).code, 404);
  assert.equal(sessions.length, 0);
});

test('utløpt eller brukt state avvises', async () => {
  const { c, sessions } = setup();
  // Startet to ganger med samme state
  const k = pkce(), url = `/api/auth/skjold/start?state=state-brukt-aaaaaaaaaaa&challenge=${k.challenge}`;
  assert.equal((await call(c.routes['GET /api/auth/skjold/start'], url, OFFENTLIG)).code, 302);
  assert.equal((await call(c.routes['GET /api/auth/skjold/start'], url, OFFENTLIG)).code, 400);
  // Svaret fra innloggingstjenesten brukt to ganger
  const r = await login(c, 'venn@eksempel.no', 'state-brukt-bbbbbbbbbbb');
  const igjen = await call(rute(c, 'GET', r.cbUrl), r.cbUrl, { ...OFFENTLIG, cookies: r.jar });
  assert.equal(igjen.code, 400);
  // Utløpt: mer enn ti minutter mellom innlogging og bytte
  const k2 = pkce(), state = 'state-utlopt-aaaaaaaaaa';
  const g = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${k2.challenge}`, 'venn@eksempel.no');
  const ekte = Date.now;
  Date.now = () => ekte() + 11 * 60000;
  try { assert.equal((await bytt(c, { state, kode: kodeFra(g.cb), verifier: k2.verifier })).code, 404); } finally { Date.now = ekte; }
  assert.equal(sessions.length, 1, 'bare den ene gyldige innloggingen');
});

test('eldre klienter uten challenge får beskjed om å oppdatere', async () => {
  const { c } = setup();
  const res = await call(c.routes['GET /api/auth/skjold/start'], '/api/auth/skjold/start?state=state-gammel-aaaaaaaaaa&app=1', OFFENTLIG);
  assert.equal(res.code, 400); assert.match(res.body, /Oppdater appen/);
  const sso = await call(c.routes['POST /api/auth/skjold/link'], '/api/auth/skjold/link', { uid: 1 });
  assert.equal(sso.code, 400); assert.match(JSON.parse(sso.body).error, /Oppdater appen/);
});

test('koden leveres ikke til fremmede adresser', async () => {
  const { c } = setup();
  // Mac-appen: bare 127.0.0.1
  const ond = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=state-retur-aaaaaaaaaa&challenge=${pkce().challenge}&retur=${encodeURIComponent('https://ond.eksempel.no/innlogget')}`, OFFENTLIG);
  assert.equal(ond.code, 400);
  // Web-appen: et ukjent opphav (Host satt av en angriper) godtas ikke
  const host = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=state-host-aaaaaaaaaaa&challenge=${pkce().challenge}`, { host: 'ond.eksempel.no', proto: 'https' });
  assert.equal(host.code, 400);
});

test('web-appen på hjemmenettet: hopp til den offentlige adressen og koden tilbake til hjemmeadressen', async () => {
  const { c } = setup();
  const k = pkce(), state = 'state-hjemme-aaaaaaaaaa';
  const g = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${k.challenge}`, 'venn@eksempel.no', { fra: { host: '192.168.1.20:8081' } });
  assert.equal(g.cb.code, 302, g.cb.body);
  const til = new URL(g.cb.headers.Location);
  assert.equal(til.origin + til.pathname, 'http://192.168.1.20:8081/api/sso/ferdig');
  assert.equal((await bytt(c, { state, kode: til.searchParams.get('kode'), verifier: k.verifier })).code, 200);
  // Siden som tar imot, gir koden videre bare i samme opphav
  const side = await call(c.routes['GET /api/sso/ferdig'], sti(g.cb.headers.Location));
  assert.match(side.body, /BroadcastChannel\('skjold-notat-sso'\)/);
  assert.match(side.body, /postMessage\(m,location\.origin\)/);
});

test('mobilappen (app=1) får en bekreftelse og en knapp med koden tilbake til appen', async () => {
  const { c, sessions } = setup();
  const k = pkce(), state = 'state-appappappappapp';
  const g = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${k.challenge}&app=1&enhet=iPhone`, 'eier@eksempel.no', { fra: { host: 'notat.lokal' } });
  assert.equal(g.cb.code, 200, g.cb.body);
  assert.match(g.cb.body, /Var det deg/);
  assert.match(g.cb.body, /på iPhone som eier@eksempel\.no/);
  assert.match(g.cb.body, /href="skjoldnotat:\/\/innlogget\?state=state-appappappappapp&amp;kode=/);
  assert.match(g.cb.body, /avbrutt=1/);
  assert.doesNotMatch(g.cb.body, /location\.href|window\.close/, 'ingen automatisk retur');
  assert.equal(sessions.length, 0, 'ingen økt før appen bytter koden');
  assert.equal((await bytt(c, { state, kode: kodeFra(g.cb), verifier: k.verifier })).code, 200);
  assert.equal(sessions.length, 1);
});

test('Mac-appen får koden til 127.0.0.1 etter bekreftelse', async () => {
  const { c } = setup();
  const k = pkce(), state = 'state-macmacmacmacmac';
  const retur = 'http://127.0.0.1:51234/innlogget';
  const g = await gjennom(c, `/api/auth/skjold/start?state=${state}&challenge=${k.challenge}&retur=${encodeURIComponent(retur)}&enhet=Mac`, 'eier@eksempel.no');
  assert.match(g.cb.body, /href="http:\/\/127\.0\.0\.1:51234\/innlogget\?state=/);
  assert.match(g.cb.body, /på Mac som/);
  assert.equal((await bytt(c, { state, kode: kodeFra(g.cb), verifier: k.verifier })).code, 200);
});

test('egen SSO (OIDC) bruker samme vern', async () => {
  const { c, sessions } = setup({ settings: { oidc_issuer: issuer, oidc_client_id: 'klient', oidc_client_secret: 'h', oidc_name: 'Authentik', public_url: 'https://notat.eksempel.no' } });
  const r = await login(c, 'venn@eksempel.no', 'state-egensso-aaaaaaaaa', { start: '/api/sso/start' });
  assert.equal(r.loc.searchParams.get('redirect_uri'), 'https://notat.eksempel.no/api/sso/callback');
  assert.equal(r.svar.code, 200);
  assert.equal(sessions[0][3], 'sso');
  // Uten challenge: avvist
  const gammel = await call(c.routes['GET /api/sso/start'], '/api/sso/start?state=state-egensso-bbbbbbbbb', OFFENTLIG);
  assert.equal(gammel.code, 400);
});

// Rollene fra setup.js: eieren av Skjold-koblingen blir administrator.
import { createSetup } from '../setup.js';
const roles = owner => createSetup({ db: { query: async () => ({ rows: [{ n: 2 }] }) }, skjold: { status: () => ({ connected: true, account: { email: owner } }) } }).ssoRole;

test('eieren av Skjold-koblingen får administratorkonto ved første innlogging', async () => {
  const { c, users } = setup({ ssoRole: roles('Sjef@Eksempel.no') });
  const r = await login(c, 'sjef@eksempel.no', 'state-eeeeeeeeeeeeeeee');
  assert.equal(r.svar.code, 200);
  assert.deepEqual([users.at(-1).email, users.at(-1).role], ['sjef@eksempel.no', 'admin']);
});

test('eieren som allerede har konto blir administrator', async () => {
  const { c, users } = setup({ ssoRole: roles('venn@eksempel.no') });
  const r = await login(c, 'venn@eksempel.no', 'state-ffffffffffffffff');
  assert.equal(r.svar.code, 200);
  assert.equal(users.find(u => u.email === 'venn@eksempel.no').role, 'admin');
});

test('et vanlig medlem fra Skjold blir medlem, ikke administrator', async () => {
  const { c, users } = setup({ ssoRole: roles('sjef@eksempel.no') });
  const r = await login(c, 'ny@eksempel.no', 'state-gggggggggggggggg');
  assert.equal(r.svar.code, 200);
  assert.equal(users.at(-1).role, 'member');
});

test('kobles til brukeren med samme skjold_sub selv om e-posten er endret', async () => {
  const { c, users, sessions } = setup();
  users[0].skjold_sub = 'skjold-ny-epost@eksempel.no';
  const r = await login(c, 'ny-epost@eksempel.no', 'state-hhhhhhhhhhhhhhhh');
  assert.equal(r.svar.code, 200);
  assert.equal(users.length, 2, 'ingen ny bruker');
  assert.equal(sessions[0][1], 1);
});

test('navn og bilde fra Skjold lagres ved innlogging', async () => {
  const { c, users } = setup();
  await login(c, 'venn@eksempel.no', 'state-iiiiiiiiiiiiiiii');
  assert.deepEqual([users[1].name, users[1].picture], ['Navn', 'https://bilde.eksempel.no/a.png']);
});

test('/api/me: ring og skjold_session er sanne bare for Skjold-økter', async () => {
  const { c, users, sessions } = setup();
  await login(c, 'venn@eksempel.no', 'state-jjjjjjjjjjjjjjjj');
  const skjoldToken = sessions[0][0];
  assert.equal(sessions[0][3], 'skjold');
  sessions.push(['lokal-token', 2, 'test']);          // vanlig innlogging med passord
  const me = async (token, uid = 2) => JSON.parse((await call(c.routes['GET /api/me'], '/api/me', { uid, token })).body);
  const a = await me(skjoldToken), b = await me('lokal-token');
  assert.deepEqual([a.skjold, a.skjold_session, a.ring], [true, true, true]);
  assert.deepEqual([b.skjold, b.skjold_session, b.ring], [true, false, false]);
  assert.equal(a.picture, 'https://bilde.eksempel.no/a.png');
  // Lokal konto uten Skjold: ingen ring.
  users.push({ id: 3, email: 'lokal@eksempel.no' }); sessions.push(['t3', 3, 'test']);
  const l = await me('t3', 3);
  assert.deepEqual([l.skjold, l.skjold_session, l.ring], [false, false, false]);
});

// «Koble til Skjold-konto»: koblingen lagres først når appen som startet, bytter koden med sin hemmelighet.
async function kobleTil(c, uid, email, { opts = {} } = {}) {
  const k = pkce();
  const r = JSON.parse((await call(c.routes['POST /api/auth/skjold/link'], '/api/auth/skjold/link', { uid, body: { challenge: k.challenge } })).body);
  const g = await gjennom(c, r.start + '&app=1', email, opts);
  return { ...g, ...k, r };
}

test('«Koble til Skjold-konto» lagrer skjold_sub på den innloggede brukeren', async () => {
  const { c, users, sessions } = setup();
  users.push({ id: 3, email: 'lokal@eksempel.no' });
  const g = await kobleTil(c, 3, 'annen@eksempel.no');
  assert.match(g.r.state, /^[0-9a-f]{36}$/);
  assert.equal(g.cb.code, 200, g.cb.body);
  assert.match(g.cb.body, /Du kobler Skjold-kontoen annen@eksempel\.no/);
  assert.equal(users.find(u => u.id === 3).skjold_sub, undefined, 'ikke koblet før appen har byttet koden');
  const svar = await bytt(c, { state: g.r.state, kode: kodeFra(g.cb), verifier: g.verifier });
  assert.deepEqual(svar.j, { linked: true });
  assert.equal(users.find(u => u.id === 3).skjold_sub, 'skjold-annen@eksempel.no');
  assert.equal(sessions.length, 0, 'ingen ny økt');
  assert.ok(!c.publicKeys.includes('POST /api/auth/skjold/link'));
});

test('en videresendt «Koble til»-lenke kobler ikke offerets Skjold-konto til angriperen', async () => {
  const { c, users } = setup();
  users.push({ id: 3, email: 'angriper@eksempel.no' });
  const g = await kobleTil(c, 3, 'venn@eksempel.no');   // offeret åpner lenken og logger inn
  // Angriperen har verifieren, men ikke koden (den gikk til offerets nettleser).
  assert.equal((await bytt(c, { state: g.r.state, verifier: g.verifier })).code, 403);
  assert.equal(users.find(u => u.id === 3).skjold_sub, undefined);
});

test('en Skjold-konto kan ikke kobles til to brukere', async () => {
  const { c, users } = setup();
  users[1].skjold_sub = 'skjold-venn@eksempel.no';
  const g = await kobleTil(c, 1, 'venn@eksempel.no');
  assert.equal(g.cb.code, 400);
  assert.equal(kodeFra(g.cb), null);
  assert.equal(users[0].skjold_sub, undefined);
});

// «Publiser som nettside» med tilgang bare for Skjold-brukere (publisering.js): ingen økt i appen, bare informasjonskapsel for siden.
test('innlogging for en publisert side gir ingen økt, og bare medlemmer slipper inn', async () => {
  const { c, users, sessions } = setup();
  const done = [];
  c.onPublishLogin(async (req, res, publish, claims) => { done.push([publish, claims.email]); res.writeHead(302, { Location: publish.til }); res.end(); });
  c.startPublishLogin('state-pppppppppppppppp', { slug: 'intern', til: '/p/intern' });
  const ok = await gjennom(c, '/api/auth/skjold/start?state=state-pppppppppppppppp', 'venn@eksempel.no', { fra: { host: 'notat.lokal' } });
  assert.equal(ok.cb.code, 302); assert.equal(ok.cb.headers.Location, '/p/intern');
  assert.deepEqual(done[0], [{ slug: 'intern', til: '/p/intern' }, 'venn@eksempel.no']);
  assert.equal(sessions.length, 0, 'ingen økt i appen');
  c.startPublishLogin('state-qqqqqqqqqqqqqqqq', { slug: 'intern', til: '/p/intern' });
  const nei = await gjennom(c, '/api/auth/skjold/start?state=state-qqqqqqqqqqqqqqqq', 'fremmed@eksempel.no');
  assert.equal(nei.cb.code, 403);
  assert.equal(done.length, 1); assert.equal(users.length, 2, 'ingen ny bruker');
});

test('barneprofil fra Skjold blir aldri administrator, og claims og sid lagres', async () => {
  ekstraClaims.set('venn@eksempel.no', { barn: true, skjold_rolle: 'barn', skjold_grenser: { alder: 12 }, sid: 'sid-barn' });
  const { c, users, sessions } = setup({ ssoRole: async () => 'admin' });
  users[1].role = 'admin';
  const r = await login(c, 'venn@eksempel.no', 'state-barn-aaaaaaaaaaaa');
  ekstraClaims.clear();
  assert.equal(r.svar.code, 200);
  const u = users[1];
  assert.equal(u.role, 'member', 'barn mister administratorrollen');
  assert.deepEqual(u.claims, { skjold_rolle: 'barn', barn: true, skjold_grenser: { alder: 12 } });
  assert.equal(sessions[0][4], 'sid-barn');
});

test('innlogging startet fra Skjold Cloud (initiate_login_uri) er stille og går til web-appen', async () => {
  const { c, sessions } = setup();
  const g = await gjennom(c, `/api/auth/skjold/initiate?iss=${encodeURIComponent(issuer)}&target_link_uri=${encodeURIComponent('https://notat.eksempel.no/?side=1')}`, 'venn@eksempel.no', { fra: { host: 'notat.lokal' } });
  assert.equal(g.loc.searchParams.get('prompt'), 'none');
  assert.equal(g.cb.code, 302);
  const til = new URL(g.cb.headers.Location);
  assert.equal(til.origin + til.pathname + '?side=1', 'https://notat.eksempel.no/?side=1');
  assert.equal(til.searchParams.get('skjold_innlogging'), g.state);
  const svar = await bytt(c, { state: g.state, kode: til.searchParams.get('skjold_kode') });
  assert.equal(svar.j.email, 'venn@eksempel.no');
  assert.equal(sessions.length, 1);
  // Bare state gir ingenting
  assert.equal((await bytt(c, { state: g.state })).code, 404);
  assert.ok(c.publicKeys.includes('GET /api/auth/skjold/initiate'));
});

test('initiate: en videresendt adresse til innloggingstjenesten gir ingen økt', async () => {
  const { c, sessions } = setup();
  const start = await call(c.routes['GET /api/auth/skjold/initiate'], `/api/auth/skjold/initiate?iss=${encodeURIComponent(issuer)}`, OFFENTLIG);
  const loc = new URL(start.headers.Location), state = loc.searchParams.get('state');
  nonces.set('kode-init-ond', ['venn@eksempel.no', loc.searchParams.get('nonce')]);
  const cb = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&code=kode-init-ond`, { ...OFFENTLIG, cookies: new Map() });
  assert.equal(cb.code, 400);
  assert.equal(sessions.length, 0);
});

test('stille innlogging uten Skjold-økt sender tilbake til innloggingssiden', async () => {
  const { c, sessions } = setup();
  const jar = new Map();
  const start = await call(c.routes['GET /api/auth/skjold/initiate'], '/api/auth/skjold/initiate?target_link_uri=' + encodeURIComponent('https://annen.eksempel.no/'), { ...OFFENTLIG, cookies: jar });
  const state = new URL(start.headers.Location).searchParams.get('state');
  const cb = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&error=login_required`, { ...OFFENTLIG, cookies: jar });
  assert.equal(cb.code, 302);
  assert.equal(cb.headers.Location, 'https://notat.eksempel.no/?skjold_innlogging_feil=login_required', 'fremmed target_link_uri ignoreres');
  assert.equal(sessions.length, 0);
});

test('initiate med feil utsteder avvises', async () => {
  const { c } = setup();
  assert.equal((await call(c.routes['GET /api/auth/skjold/initiate'], '/api/auth/skjold/initiate?iss=https://falsk.eksempel.no')).code, 400);
});
