// Tester for personlisten (GET /api/users): gjester ser ikke e-posten til alle på serveren.
// Kjør med: cd server && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'notat-personer-'));
const { createFeatures } = await import('../features.js');

const USERS = [
  { id: 1, email: 'admin@eksempel.no', role: 'admin', totp_enabled: true, last_seen: '2026-12-01', created_at: '2026-01-01' },
  { id: 2, email: 'eier@eksempel.no', role: 'member', totp_enabled: false, last_seen: '2026-12-02', created_at: '2026-01-02' },
  { id: 3, email: 'gjest@eksempel.no', role: 'guest', totp_enabled: false, last_seen: '2026-12-03', created_at: '2026-01-03' },
  { id: 4, email: 'medgjest@eksempel.no', role: 'member', totp_enabled: false, last_seen: null, created_at: '2026-01-04' },
  { id: 5, email: 'fremmed@eksempel.no', role: 'member', totp_enabled: false, last_seen: null, created_at: '2026-01-05' }
];
// Bruker 2 har delt siden «p» med gjesten (3) og med bruker 4.
const SHARES = [{ owner_id: 2, page_id: 'p', member_id: 3 }, { owner_id: 2, page_id: 'p', member_id: 4 }];

function lag() {
  const db = { async query(sql, p = []) {
    if (sql.startsWith('SELECT id, email, name, picture')) return { rows: USERS.map(u => ({ ...u })) };
    if (sql.includes('FROM shares s')) {
      const uid = p[0], rows = [];
      for (const s of SHARES) if (s.owner_id === uid || s.member_id === uid) rows.push({ a: s.owner_id, b: s.member_id });
      for (const s of SHARES) if (s.member_id === uid) for (const o of SHARES) if (o.owner_id === s.owner_id && o.page_id === s.page_id) rows.push({ a: o.member_id, b: o.owner_id });
      return { rows };
    }
    return { rows: [] };
  } };
  let svar;
  const f = createFeatures({ db, send: (res, code, b) => { svar = { code, b } }, readJson: async () => ({}), audit: () => {}, isAdmin: async uid => uid === 1,
    hash: x => x, verify: () => false, settings: {}, saveSetting: async () => {}, cors: {} });
  return async uid => { await f.routes['GET /api/users']({}, {}, uid); return svar.b; };
}

test('gjesten ser bare seg selv og dem de deler sider med', async () => {
  const liste = await lag()(3);
  assert.deepEqual(liste.map(u => u.id), [2, 3, 4]);
  assert.ok(!liste.some(u => u.email === 'admin@eksempel.no' || u.email === 'fremmed@eksempel.no'));
  const eier = liste.find(u => u.id === 2);
  assert.equal(eier.totp_enabled, undefined); assert.equal(eier.last_seen, undefined); assert.equal(eier.role, undefined);
  assert.equal(liste.find(u => u.id === 3).totp_enabled, false);
});

test('gjest uten delte sider ser bare seg selv', async () => {
  SHARES.length = 0;
  try { assert.deepEqual((await lag()(3)).map(u => u.id), [3]); }
  finally { SHARES.push({ owner_id: 2, page_id: 'p', member_id: 3 }, { owner_id: 2, page_id: 'p', member_id: 4 }); }
});

test('medlemmer ser alle, men ikke tofaktor og sist aktiv for andre', async () => {
  const liste = await lag()(2);
  assert.equal(liste.length, 5);
  assert.equal(liste.find(u => u.id === 1).totp_enabled, undefined);
  assert.equal(liste.find(u => u.id === 1).role, 'admin');
  assert.equal(liste.find(u => u.id === 2).last_seen, '2026-12-02');
});

test('administratoren ser alt', async () => {
  const liste = await lag()(1);
  assert.equal(liste.length, 5);
  assert.equal(liste.find(u => u.id === 3).totp_enabled, false);
  assert.ok(liste.every(u => u.canEdit));
});
