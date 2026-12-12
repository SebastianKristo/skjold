import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { sandkasseBruker } from './tex-sandkasse.js';
import { join } from 'node:path';

export function openDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  // TeX kjører som en annen bruker (tex-sandkasse.js). Den skal ikke kunne lese databasen eller dokumentene.
  if (sandkasseBruker()) { try { chmodSync(dataDir, 0o700) } catch { /* f.eks. skrivebeskyttet */ } }
  const db = new DatabaseSync(join(dataDir, 'kobling.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user', pass TEXT, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL,
      link_role TEXT NOT NULL DEFAULT 'none', updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ydocs (doc_id TEXT PRIMARY KEY, state BLOB NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS memberships (doc_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (doc_id, user_id));
    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY, doc_id TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL,
      invited_by TEXT NOT NULL, expires INTEGER NOT NULL, accepted INTEGER
    );
    CREATE TABLE IF NOT EXISTS figs (doc_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (doc_id, hash));
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mail_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, to_addr TEXT NOT NULL, subject TEXT NOT NULL,
      status TEXT NOT NULL, error TEXT, created INTEGER NOT NULL,
      user_id TEXT, doc_id TEXT, url TEXT, body TEXT, attachments TEXT
    );
  `);
  // Skjold-bruker: skjold_sub kobler kontoen til Skjold Cloud. avatar er bildet som vises.
  // skjold_picture er bildet fra Skjold ved siste synk. avatar_local = 1 når brukeren har satt eget bilde.
  // sessions.via er 'skjold' når økten er startet med «Logg inn med Skjold».
  const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
  const add = (t, c, def) => { if (!cols(t).includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`) };
  add('users', 'skjold_sub', 'TEXT');
  add('users', 'avatar', "TEXT NOT NULL DEFAULT ''");
  add('users', 'skjold_picture', "TEXT NOT NULL DEFAULT ''");
  add('users', 'avatar_local', 'INTEGER NOT NULL DEFAULT 0');
  add('sessions', 'via', "TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_skjold_sub ON users (skjold_sub) WHERE skjold_sub IS NOT NULL');
  return db;
}

export const getSetting = (db, key, fallback) => {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : fallback;
};
export const setSetting = (db, key, value) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
