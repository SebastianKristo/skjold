// Tester for «Logg inn med Skjold» (OIDC fra koblingssvaret), med en falsk innloggingstjeneste.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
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

function setup({ oidc = true, ssoRole } = {}) {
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
  const c = createCollab({ db, send, ...(ssoRole ? { ssoRole } : {}), readJson: async () => ({}), audit: () => {}, isAdmin: async () => false, settings: {}, saveWs: async () => {}, workspace: async () => ({}), FILES: '/tmp', cors: {}, hash: s => 'h:' + s, skjold, publicBase: () => 'http://lokal' });
  return { c, users, sessions, updates };
}
const call = async (h, url, uid = null, token = '') => {
  const res = { code: 0, headers: {}, body: '', writeHead(c, hd) { this.code = c; Object.assign(this.headers, hd); }, end(b = '') { this.body = String(b); } };
  await h({ url, headers: { host: 'notat.lokal', 'user-agent': 'test', ...(token ? { authorization: 'Bearer ' + token } : {}) } }, res, uid);
  return res;
};

async function login(c, email, state) {
  const start = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=${state}`);
  assert.equal(start.code, 302);
  const loc = new URL(start.headers.Location);
  assert.equal(loc.origin + loc.pathname, issuer + '/auth');
  assert.equal(loc.searchParams.get('redirect_uri'), 'https://notat.eksempel.no/api/auth/skjold/callback');
  assert.equal(loc.searchParams.get('client_id'), 'klient');
  const code = 'kode-' + state; nonces.set(code, [email, loc.searchParams.get('nonce')]);
  return call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&code=${code}`);
}

test('ruter for Skjold-innlogging er offentlige', () => {
  const { c } = setup();
  assert.ok(c.publicKeys.includes('GET /api/auth/skjold/start'));
  assert.ok(c.publicKeys.includes('GET /api/auth/skjold/callback'));
});

test('sso/config viser Skjold når koblingen har oidc', async () => {
  assert.equal(JSON.parse((await call(setup().c.routes['GET /api/sso/config'], '/api/sso/config')).body).skjold, true);
  assert.equal(JSON.parse((await call(setup({ oidc: false }).c.routes['GET /api/sso/config'], '/api/sso/config')).body).skjold, false);
});

test('kobles til eksisterende bruker på e-post', async () => {
  const { c, users, sessions, updates } = setup();
  const res = await login(c, 'Venn@Eksempel.no', 'state-aaaaaaaaaaaaaaaa');
  assert.equal(res.code, 200, res.body);
  assert.equal(lastToken.redirect_uri, 'https://notat.eksempel.no/api/auth/skjold/callback');
  assert.equal(lastToken.client_secret, 'hemmelig');
  assert.equal(users.length, 2, 'ingen ny bruker');
  assert.equal(sessions[0][1], 2);
  assert.deepEqual(updates[0], [2, 'skjold-Venn@Eksempel.no', 'Navn', 'https://bilde.eksempel.no/a.png']);
  const poll = await call(c.routes['GET /api/sso/poll'], '/api/sso/poll?state=state-aaaaaaaaaaaaaaaa');
  assert.equal(poll.code, 200);
  assert.equal(JSON.parse(poll.body).email, 'venn@eksempel.no');
});

test('nytt medlem fra Skjold Cloud får konto', async () => {
  const { c, users } = setup();
  const res = await login(c, 'ny@eksempel.no', 'state-bbbbbbbbbbbbbbbb');
  assert.equal(res.code, 200, res.body);
  assert.equal(users.at(-1).email, 'ny@eksempel.no');
});

test('ukjent e-post som ikke er medlem avvises', async () => {
  const { c, users, sessions } = setup();
  const res = await login(c, 'fremmed@eksempel.no', 'state-cccccccccccccccc');
  assert.equal(res.code, 400);
  assert.equal(users.length, 2); assert.equal(sessions.length, 0);
});

test('uten kobling er Skjold-innlogging av', async () => {
  const { c } = setup({ oidc: false });
  const res = await call(c.routes['GET /api/auth/skjold/start'], '/api/auth/skjold/start?state=state-dddddddddddddddd');
  assert.equal(res.code, 400);
});

// Rollene fra setup.js: eieren av Skjold-koblingen blir administrator.
import { createSetup } from '../setup.js';
const roles = owner => createSetup({ db: { query: async () => ({ rows: [{ n: 2 }] }) }, skjold: { status: () => ({ connected: true, account: { email: owner } }) } }).ssoRole;

test('eieren av Skjold-koblingen får administratorkonto ved første innlogging', async () => {
  const { c, users } = setup({ ssoRole: roles('Sjef@Eksempel.no') });
  const res = await login(c, 'sjef@eksempel.no', 'state-eeeeeeeeeeeeeeee');
  assert.equal(res.code, 200, res.body);
  assert.deepEqual([users.at(-1).email, users.at(-1).role], ['sjef@eksempel.no', 'admin']);
});

test('eieren som allerede har konto blir administrator', async () => {
  const { c, users } = setup({ ssoRole: roles('venn@eksempel.no') });
  const res = await login(c, 'venn@eksempel.no', 'state-ffffffffffffffff');
  assert.equal(res.code, 200, res.body);
  assert.equal(users.find(u => u.email === 'venn@eksempel.no').role, 'admin');
});

test('et vanlig medlem fra Skjold blir medlem, ikke administrator', async () => {
  const { c, users } = setup({ ssoRole: roles('sjef@eksempel.no') });
  const res = await login(c, 'ny@eksempel.no', 'state-gggggggggggggggg');
  assert.equal(res.code, 200, res.body);
  assert.equal(users.at(-1).role, 'member');
});

test('kobles til brukeren med samme skjold_sub selv om e-posten er endret', async () => {
  const { c, users, sessions } = setup();
  users[0].skjold_sub = 'skjold-ny-epost@eksempel.no';
  const res = await login(c, 'ny-epost@eksempel.no', 'state-hhhhhhhhhhhhhhhh');
  assert.equal(res.code, 200, res.body);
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
  const me = async token => JSON.parse((await call(c.routes['GET /api/me'], '/api/me', 2, token)).body);
  const a = await me(skjoldToken), b = await me('lokal-token');
  assert.deepEqual([a.skjold, a.skjold_session, a.ring], [true, true, true]);
  assert.deepEqual([b.skjold, b.skjold_session, b.ring], [true, false, false]);
  assert.equal(a.picture, 'https://bilde.eksempel.no/a.png');
  // Lokal konto uten Skjold: ingen ring.
  users.push({ id: 3, email: 'lokal@eksempel.no' }); sessions.push(['t3', 3, 'test']);
  const l = JSON.parse((await call(c.routes['GET /api/me'], '/api/me', 3, 't3')).body);
  assert.deepEqual([l.skjold, l.skjold_session, l.ring], [false, false, false]);
});

test('«Koble til Skjold-konto» lagrer skjold_sub på den innloggede brukeren', async () => {
  const { c, users, sessions } = setup();
  users.push({ id: 3, email: 'lokal@eksempel.no' });
  const r = JSON.parse((await call(c.routes['POST /api/auth/skjold/link'], '/api/auth/skjold/link', 3)).body);
  assert.match(r.state, /^[0-9a-f]{36}$/);
  // Skjold-kontoen har en annen e-post enn den lokale kontoen.
  const res = await login(c, 'annen@eksempel.no', r.state);
  assert.equal(res.code, 200, res.body);
  assert.equal(users.find(u => u.id === 3).skjold_sub, 'skjold-annen@eksempel.no');
  assert.equal(sessions.length, 0, 'ingen ny økt');
  const poll = await call(c.routes['GET /api/sso/poll'], '/api/sso/poll?state=' + r.state);
  assert.deepEqual(JSON.parse(poll.body), { linked: true });
  assert.ok(!c.publicKeys.includes('POST /api/auth/skjold/link'));
});

test('en Skjold-konto kan ikke kobles til to brukere', async () => {
  const { c, users } = setup();
  users[1].skjold_sub = 'skjold-venn@eksempel.no';
  const r = JSON.parse((await call(c.routes['POST /api/auth/skjold/link'], '/api/auth/skjold/link', 1)).body);
  const res = await login(c, 'venn@eksempel.no', r.state);
  assert.equal(res.code, 400);
  assert.equal(users[0].skjold_sub, undefined);
});

test('mobilappen (app=1) får en knapp tilbake til appen etter innlogging', async () => {
  const { c } = setup();
  const state = 'state-appappappappapp';
  const start = await call(c.routes['GET /api/auth/skjold/start'], `/api/auth/skjold/start?state=${state}&app=1`);
  const nonce = new URL(start.headers.Location).searchParams.get('nonce');
  nonces.set('kode-app', ['eier@eksempel.no', nonce]);
  const res = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&code=kode-app`);
  assert.equal(res.code, 200, res.body);
  assert.match(res.body, /href="skjoldnotat:\/\/innlogget"/);
  assert.doesNotMatch(res.body, /window\.close/);
  // Nettleseren (uten app=1) lukker vinduet selv, som før
  const web = await login(c, 'eier@eksempel.no', 'state-webwebwebwebweb');
  assert.doesNotMatch(web.body, /skjoldnotat:/);
  assert.match(web.body, /window\.close/);
});

// «Publiser som nettside» med tilgang bare for Skjold-brukere (publisering.js): ingen økt i appen, bare informasjonskapsel for siden.
test('innlogging for en publisert side gir ingen økt, og bare medlemmer slipper inn', async () => {
  const { c, users, sessions } = setup();
  const done = [];
  c.onPublishLogin(async (req, res, publish, claims) => { done.push([publish, claims.email]); res.writeHead(302, { Location: publish.til }); res.end(); });
  c.startPublishLogin('state-pppppppppppppppp', { slug: 'intern', til: '/p/intern' });
  const ok = await login(c, 'venn@eksempel.no', 'state-pppppppppppppppp');
  assert.equal(ok.code, 302); assert.equal(ok.headers.Location, '/p/intern');
  assert.deepEqual(done[0], [{ slug: 'intern', til: '/p/intern' }, 'venn@eksempel.no']);
  assert.equal(sessions.length, 0, 'ingen økt i appen');
  c.startPublishLogin('state-qqqqqqqqqqqqqqqq', { slug: 'intern', til: '/p/intern' });
  const nei = await login(c, 'fremmed@eksempel.no', 'state-qqqqqqqqqqqqqqqq');
  assert.equal(nei.code, 403);
  assert.equal(done.length, 1); assert.equal(users.length, 2, 'ingen ny bruker');
});

test('barneprofil fra Skjold blir aldri administrator, og claims og sid lagres', async () => {
  ekstraClaims.set('venn@eksempel.no', { barn: true, skjold_rolle: 'barn', skjold_grenser: { alder: 12 }, sid: 'sid-barn' });
  const { c, users, sessions } = setup({ ssoRole: async () => 'admin' });
  users[1].role = 'admin';
  const res = await login(c, 'venn@eksempel.no', 'state-barn-aaaaaaaaaaaa');
  ekstraClaims.clear();
  assert.equal(res.code, 200, res.body);
  const u = users[1];
  assert.equal(u.role, 'member', 'barn mister administratorrollen');
  assert.deepEqual(u.claims, { skjold_rolle: 'barn', barn: true, skjold_grenser: { alder: 12 } });
  assert.equal(sessions[0][4], 'sid-barn');
});

test('innlogging startet fra Skjold Cloud (initiate_login_uri) er stille og går til web-appen', async () => {
  const { c, sessions } = setup();
  const start = await call(c.routes['GET /api/auth/skjold/initiate'], `/api/auth/skjold/initiate?iss=${encodeURIComponent(issuer)}&target_link_uri=${encodeURIComponent('https://notat.eksempel.no/?side=1')}`);
  assert.equal(start.code, 302, start.body);
  const loc = new URL(start.headers.Location);
  assert.equal(loc.searchParams.get('prompt'), 'none');
  const state = loc.searchParams.get('state'), code = 'kode-init';
  nonces.set(code, ['venn@eksempel.no', loc.searchParams.get('nonce')]);
  const cb = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&code=${code}`);
  assert.equal(cb.code, 302);
  assert.equal(cb.headers.Location, `https://notat.eksempel.no/?side=1&skjold_innlogging=${state}`);
  assert.equal(sessions.length, 1);
  const poll = await call(c.routes['GET /api/sso/poll'], '/api/sso/poll?state=' + state);
  assert.equal(JSON.parse(poll.body).email, 'venn@eksempel.no');
  assert.ok(c.publicKeys.includes('GET /api/auth/skjold/initiate'));
});

test('stille innlogging uten Skjold-økt sender tilbake til innloggingssiden', async () => {
  const { c, sessions } = setup();
  const start = await call(c.routes['GET /api/auth/skjold/initiate'], '/api/auth/skjold/initiate?target_link_uri=' + encodeURIComponent('https://annen.eksempel.no/'));
  const state = new URL(start.headers.Location).searchParams.get('state');
  const cb = await call(c.routes['GET /api/auth/skjold/callback'], `/api/auth/skjold/callback?state=${state}&error=login_required`);
  assert.equal(cb.code, 302);
  assert.equal(cb.headers.Location, 'https://notat.eksempel.no/?skjold_innlogging_feil=login_required', 'fremmed target_link_uri ignoreres');
  assert.equal(sessions.length, 0);
});

test('initiate med feil utsteder avvises', async () => {
  const { c } = setup();
  assert.equal((await call(c.routes['GET /api/auth/skjold/initiate'], '/api/auth/skjold/initiate?iss=https://falsk.eksempel.no')).code, 400);
});
