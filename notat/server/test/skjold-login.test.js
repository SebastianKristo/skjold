// Tester for «Logg inn med Skjold» (OIDC fra koblingssvaret), med en falsk innloggingstjeneste.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createCollab } from '../collab.js';

let idp, issuer, lastToken = null;
const nonces = new Map();   // code -> nonce
before(async () => {
  idp = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      const j = x => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
      if (req.url === '/.well-known/openid-configuration') return j({ authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token' });
      if (req.url === '/token') {
        const p = new URLSearchParams(body); lastToken = Object.fromEntries(p);
        const [email, nonce] = nonces.get(p.get('code'));
        const claims = { iss: issuer, aud: 'klient', sub: 'skjold-' + email, email, name: 'Navn', picture: 'https://bilde.eksempel.no/a.png', nonce };
        return j({ id_token: ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.'), access_token: 'at' });
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise(ok => idp.listen(0, '127.0.0.1', ok));
  issuer = `http://127.0.0.1:${idp.address().port}`;
});
after(() => new Promise(ok => idp.close(ok)));

function setup({ oidc = true } = {}) {
  const users = [{ id: 1, email: 'eier@eksempel.no' }, { id: 2, email: 'venn@eksempel.no' }], sessions = [], updates = [];
  const db = {
    async query(sql, p = []) {
      if (sql.startsWith('SELECT id, email FROM users WHERE email=$1')) return { rows: users.filter(u => u.email === p[0]) };
      if (sql.startsWith('INSERT INTO users')) { const u = { id: users.length + 1, email: p[0] }; users.push(u); return { rows: [u] }; }
      if (sql.startsWith('UPDATE users SET skjold_sub')) { updates.push(p); return { rows: [] }; }
      if (sql.startsWith('INSERT INTO sessions')) { sessions.push(p); return { rows: [] }; }
      throw new Error('Uventet SQL: ' + sql);
    }
  };
  const skjold = { oidc: () => oidc ? { issuer, client_id: 'klient', client_secret: 'hemmelig' } : null, publicUrl: () => 'https://notat.eksempel.no', isMember: async e => e === 'ny@eksempel.no' };
  const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const c = createCollab({ db, send, readJson: async () => ({}), audit: () => {}, isAdmin: async () => false, settings: {}, saveWs: async () => {}, workspace: async () => ({}), FILES: '/tmp', cors: {}, hash: s => 'h:' + s, skjold, publicBase: () => 'http://lokal' });
  return { c, users, sessions, updates };
}
const call = async (h, url) => {
  const res = { code: 0, headers: {}, body: '', writeHead(c, hd) { this.code = c; Object.assign(this.headers, hd); }, end(b = '') { this.body = String(b); } };
  await h({ url, headers: { host: 'notat.lokal', 'user-agent': 'test' } }, res);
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
