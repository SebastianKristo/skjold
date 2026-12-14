// Skjold Huske · databasen (node:sqlite), med samme form som server/db.js i Skjoldlab, så Gjøremål- og Huske-koden kan
// kopieres uendret: db.exec/prepare/transaction, q(sql) med .pluck(), kv.get/set/del og OWNER.
// Fila er <DATA_DIR>/huske.db. Den åpnes når modulen lastes (som i lab), så DATA_DIR må være satt før første import.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DATA_DIR = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : resolve('data');
const fil = process.env.HUSKE_DB === ':memory:' ? ':memory:' : join(DATA_DIR, 'huske.db');
if (fil !== ':memory:') mkdirSync(DATA_DIR, { recursive: true });
const raw = new DatabaseSync(fil);
raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');

// better-sqlite3 og node:sqlite binder nesten likt. Forskjellene glattes ut her:
// - navngitte parametre som ikke står i SQL-en, hoppes over (node:sqlite sier ellers «Unknown named parameter»)
// - true/false blir 1/0 og undefined blir null
// - .pluck() gir første kolonne
const verdi = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
const NAVNGITT = /[@:$]([A-Za-z_]\w*)/g;
function wrap(sql) {
  const s = raw.prepare(sql);
  const navn = new Set([...sql.matchAll(NAVNGITT)].map((m) => m[1]));
  const erObj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x) && !(x instanceof Uint8Array);
  // better-sqlite3 tar navngitte og posisjonelle i hvilken som helst rekkefølge; node:sqlite vil ha objektet først.
  const args = (a) => {
    const ut = a.map((x) => {
      if (erObj(x)) { const o = {}; for (const [k, v] of Object.entries(x)) if (navn.has(k)) o[k] = verdi(v); return o; }
      return verdi(x);
    });
    const i = ut.findIndex(erObj);
    return i > 0 ? [ut[i], ...ut.slice(0, i), ...ut.slice(i + 1)] : ut;
  };
  let plukk = false;
  const st = {
    get(...a) { const r = s.get(...args(a)); return plukk ? (r ? Object.values(r)[0] : undefined) : r; },
    all(...a) { const r = s.all(...args(a)); return plukk ? r.map((x) => Object.values(x)[0]) : r; },
    run(...a) { const r = s.run(...args(a)); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
    pluck(on = true) { plukk = on; return st; },
    iterate(...a) { return st.all(...a)[Symbol.iterator](); },
  };
  return st;
}

let dybde = 0;
export const db = {
  exec: (sql) => raw.exec(sql),
  prepare: (sql) => wrap(sql),
  get inTransaction() { return dybde > 0; },
  /** Som better-sqlite3: db.transaction(fn) gir en funksjon som kjører fn i en transaksjon (nøstet: savepoint). */
  transaction(fn) {
    return (...a) => {
      const sp = `sp${dybde}`;
      raw.exec(dybde ? `SAVEPOINT ${sp}` : 'BEGIN');
      dybde++;
      try {
        const r = fn(...a);
        dybde--;
        raw.exec(dybde ? `RELEASE ${sp}` : 'COMMIT');
        return r;
      } catch (e) {
        dybde--;
        raw.exec(dybde ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK');
        throw e;
      }
    };
  },
  close: () => raw.close(),
  /** Konsistent kopi (nattkopien og «Last ned sikkerhetskopi»). */
  sikkerhetskopi: (til) => raw.exec(`VACUUM INTO '${String(til).replace(/'/g, "''")}'`),
};

// Brukerne (samme tabellnavn og kolonner som lab bruker i Gjøremål: users, role, is_main_admin, created).
// Huske har egne brukere: passord (scrypt) og/eller Skjold-konto (skjold_sub).
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL DEFAULT '',
  pw_hash TEXT, pw_salt TEXT, role TEXT NOT NULL DEFAULT 'bruker', is_main_admin INTEGER NOT NULL DEFAULT 0,
  skjold_sub TEXT UNIQUE, email TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, last_login INTEGER
);
CREATE TABLE IF NOT EXISTS kv (user TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user, key));
`);

/** Eieren av det som gjelder hele serveren (kv), og id-en til den første brukeren (som i lab). */
export const OWNER = 'owner';

const STMTS = new Map();
export function q(sql) {
  let s = STMTS.get(sql);
  if (s) return s.pluck(false);
  s = wrap(sql);
  if (STMTS.size >= 2000) STMTS.delete(STMTS.keys().next().value);
  STMTS.set(sql, s);
  return s;
}

export const kv = {
  get(user, key, fallback = null) {
    const r = q('SELECT value FROM kv WHERE user=? AND key=?').get(user, key);
    if (!r) return fallback;
    try { return JSON.parse(r.value); } catch { return fallback; }
  },
  set(user, key, value) {
    q('INSERT INTO kv(user,key,value) VALUES(?,?,?) ON CONFLICT(user,key) DO UPDATE SET value=excluded.value').run(user, key, JSON.stringify(value));
  },
  del(user, key) { q('DELETE FROM kv WHERE user=? AND key=?').run(user, key); },
  delPrefix(user, prefix) { q("DELETE FROM kv WHERE user=? AND key LIKE ? ESCAPE '\\'").run(user, prefix.replace(/[%_\\]/g, '\\$&') + '%'); },
};
