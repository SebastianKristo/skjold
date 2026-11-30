// Tester for førstegangsoppsettet (setup.js) med en liten falsk database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSetup } from '../setup.js';
import { dbMembers } from '../skjold.js';

function fakeDb(users = []) {
  const sessions = [];
  const db = {
    users, sessions,
    async query(sql, p = []) {
      sql = sql.replace(/\s+/g, ' ').trim();
      if (sql === 'SELECT count(*)::int n FROM users') return { rows: [{ n: users.length }] };
      if (sql === "SELECT count(*)::int n FROM users WHERE role='admin'") return { rows: [{ n: users.filter(u => u.role === 'admin').length }] };
      if (sql === 'SELECT role FROM users WHERE id=$1') return { rows: users.filter(u => u.id === p[0]) };
      if (sql === 'SELECT id FROM users WHERE skjold_sub=$1') return { rows: users.filter(u => u.skjold_sub === p[0]) };
      if (sql === 'SELECT id FROM users WHERE email=$1') return { rows: users.filter(u => u.email === p[0]) };
      if (sql.startsWith("UPDATE users SET role='admin' WHERE id=(SELECT min(id)")) {
        if (users.length && !users.some(u => u.role === 'admin')) users[0].role = 'admin';
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO users(email, pw_hash, role, name) SELECT')) {
        if (users.some(u => u.role === 'admin')) return { rows: [] };
        let u = users.find(x => x.email === p[0]);
        if (u) Object.assign(u, { pw_hash: p[1], role: 'admin' });
        else users.push(u = { id: users.length + 1, email: p[0], pw_hash: p[1], role: 'admin', name: p[2] });
        return { rows: [{ id: u.id }] };
      }
      if (sql.startsWith('INSERT INTO users(email, pw_hash, role, name, picture, skjold_sub)')) {
        if (!users.some(u => u.email === p[0])) users.push({ id: users.length + 1, email: p[0], role: p[2], name: p[3] });
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE users SET name=coalesce')) {
        const u = users.find(x => x.id === p[0]); if (sql.includes("role='admin'")) u.role = 'admin';
        Object.assign(u, { name: p[1] ?? u.name, picture: p[2], skjold_sub: p[3] ?? u.skjold_sub });
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO sessions')) { sessions.push(p); return { rows: [] }; }
      throw new Error('Uventet SQL: ' + sql);
    }
  };
  return db;
}
const send = (res, code, body) => { res.code = code; res.body = body; };
const make = ({ users, env = {}, settings = {}, skjold } = {}) => {
  const db = fakeDb(users);
  let body = {};
  const s = createSetup({ db, hash: pw => 'h:' + pw, send, readJson: async () => body, env, settings, skjold });
  const call = async (key, b) => { body = b || {}; const res = {}; await s.routes[key]({ headers: { 'user-agent': 'test' } }, res); return res; };
  return { s, db, call };
};

test('første administrator kan lages selv om ALLOW_SIGNUP=false', async () => {
  const { s, db, call } = make({ env: { ALLOW_SIGNUP: 'false' } });
  assert.equal((await call('GET /api/setup')).body.needsAdmin, true);
  const res = await call('POST /api/setup/admin', { name: 'Ola', email: 'Ola@Eksempel.no', password: 'langtpassord' });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.ok(res.body.token);
  assert.deepEqual([db.users[0].email, db.users[0].role, db.users[0].name], ['ola@eksempel.no', 'admin', 'Ola']);
  assert.equal(db.sessions[0][1], 1);
  assert.equal(await s.isAdmin(1), true);
  assert.equal((await call('GET /api/setup')).body.needsAdmin, false);
});

test('oppsettet er låst når det finnes brukere', async () => {
  const { db, call } = make({ users: [{ id: 1, email: 'admin@eksempel.no', role: 'admin' }] });
  const res = await call('POST /api/setup/admin', { email: 'inntrenger@eksempel.no', password: 'langtpassord' });
  assert.equal(res.code, 403);
  assert.equal(db.users.length, 1);
  assert.equal(db.sessions.length, 0);
});

test('eldre server: første konto blir administrator ved oppstart, og oppsettet er låst', async () => {
  const { s, db, call } = make({ users: [{ id: 1, email: 'a@eksempel.no', role: 'member' }, { id: 2, email: 'b@eksempel.no', role: 'member' }] });
  await s.ensureAdmin();
  assert.equal(db.users[0].role, 'admin');
  assert.equal(db.users[1].role, 'member');
  assert.equal((await call('POST /api/setup/admin', { email: 'c@eksempel.no', password: 'langtpassord' })).code, 403);
});

test('ugyldig e-post eller kort passord avvises', async () => {
  const { call } = make();
  assert.equal((await call('POST /api/setup/admin', { email: 'ikke-epost', password: 'langtpassord' })).code, 400);
  assert.equal((await call('POST /api/setup/admin', { email: 'a@eksempel.no', password: 'kort' })).code, 400);
});

test('registreringen følger ALLOW_SIGNUP og innstillingene etter første bruker', async () => {
  assert.equal(await make().s.signupRole(), 'admin', 'tom server');
  const users = () => [{ id: 1, email: 'a@eksempel.no', role: 'admin' }];
  assert.equal(await make({ users: users() }).s.signupRole(), null, 'stengt som standard');
  assert.equal(await make({ users: users(), env: { ALLOW_SIGNUP: 'true' } }).s.signupRole(), 'member');
  assert.equal(await make({ users: users(), settings: { allow_signup: 'true' } }).s.signupRole(), 'member');
  assert.equal(await make({ users: users(), settings: { allow_guests: 'true' } }).s.signupRole(), 'guest');
});

test('status viser Skjold-koblingen og eierens e-post bare før oppsettet', async () => {
  const skjold = { status: () => ({ connected: true, oidc: true, account: { email: 'eier@eksempel.no' } }) };
  assert.deepEqual((await make({ skjold }).call('GET /api/setup')).body,
    { needsAdmin: true, signup: false, skjold: { koblet: true, login: true, kontoEpost: 'eier@eksempel.no' } });
  const ferdig = await make({ skjold, users: [{ id: 1, email: 'eier@eksempel.no', role: 'admin' }] }).call('GET /api/setup');
  assert.equal(ferdig.body.skjold.kontoEpost, '');
});

test('eier fra Skjold blir administrator ved medlemssynk', async () => {
  const db = fakeDb();
  await dbMembers(db, pw => 'h:' + pw).sync([{ email: 'Eier@eksempel.no', role: 'owner', name: 'Eier' }, { email: 'venn@eksempel.no', name: 'Venn' }]);
  assert.deepEqual(db.users.map(u => [u.email, u.role]), [['eier@eksempel.no', 'admin'], ['venn@eksempel.no', 'member']]);
  const s = createSetup({ db, skjold: { status: () => ({ connected: true, account: { email: 'eier@eksempel.no' } }) } });
  assert.equal(await s.needsAdmin(), false);
  assert.equal(await s.ssoRole('EIER@eksempel.no', 'skjold'), 'admin');
  assert.equal(await s.ssoRole('venn@eksempel.no', 'skjold'), 'member');
});

test('eier som alt var medlem blir administrator ved neste synk', async () => {
  const db = fakeDb([{ id: 1, email: 'eier@eksempel.no', role: 'member' }]);
  await dbMembers(db, pw => 'h:' + pw).sync([{ email: 'eier@eksempel.no', role: 'owner' }]);
  assert.equal(db.users[0].role, 'admin');
});

test('setup-rutene er offentlige', () => {
  assert.deepEqual(make().s.publicKeys.sort(), ['GET /api/setup', 'POST /api/setup/admin']);
});

test('medlemssynk finner brukeren på skjold_sub før e-post, og oppdaterer navn og bilde', async () => {
  const db = fakeDb([{ id: 1, email: 'gammel@eksempel.no', role: 'member', skjold_sub: 'u9', name: 'Gammelt navn' }]);
  const r = await dbMembers(db, pw => 'h:' + pw).sync([{ sub: 'u9', email: 'ny-epost@eksempel.no', name: 'Nytt navn', picture: 'https://hjem.eksempel.no/oauth/bilde/u9?v=2' }]);
  assert.deepEqual(r, { created: 0, linked: 1 });
  assert.equal(db.users.length, 1, 'ingen ny konto');
  assert.deepEqual([db.users[0].name, db.users[0].picture], ['Nytt navn', 'https://hjem.eksempel.no/oauth/bilde/u9?v=2']);
});
