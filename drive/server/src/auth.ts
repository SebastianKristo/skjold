import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;

// ---------- passord (scrypt) ----------
const N = 16384;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32, { N, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(stored: string | null | undefined, password: string): Promise<boolean> {
  if (!stored) return false;
  const [scheme, n, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const got = await scrypt(password ?? '', Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(got, expected);
}

/** Krav til nye passord. Gir en feilmelding, eller null hvis passordet er greit. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < 8) return 'Passordet må være minst 8 tegn';
  if (password.length > 200) return 'Passordet er for langt';
  return null;
}

export const validEmail = (s: unknown): s is string => typeof s === 'string' && /^[^\s@]+@[^\s@]+$/.test(s) && s.length <= 200;

/** Brukernavnet blir navnet på mappa i /filer, så det må være trygt som mappenavn. */
export const validUsername = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9._-]{0,31}$/.test(s);

/** Lag et ledig brukernavn av e-post eller navn («kari.nordmann@eksempel.no» → «kari.nordmann»). */
export function suggestUsername(db: Db, email?: string | null, name?: string | null): string {
  const raw =
    (email?.split('@')[0] || name || 'bruker')
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'o')
      .replace(/å/g, 'a')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, 28) || 'bruker';
  let u = raw;
  for (let i = 2; db.get('SELECT 1 FROM users WHERE username = ?', u); i++) u = `${raw}${i}`;
  return u;
}

// ---------- økter ----------
// Tokenet er tilfeldig. Bare sha256 av det lagres, så en lekket database gir ikke innlogging.
const SESSION_DAYS = 365;
export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const randomKey = (bytes = 24) => randomBytes(bytes).toString('base64url');

export interface UserRow {
  id: string;
  username: string;
  email: string | null;
  name: string;
  avatar_url: string | null;
  avatar_custom: number;
  role: 'admin' | 'user';
  password_hash: string | null;
  skjold_sub: string | null;
  quota_bytes: number | null;
  disabled: number;
  created_at: number;
  /** Bare satt for brukeren i forespørselen: om økten er startet med «Logg inn med Skjold». */
  session_skjold?: number;
  session_device?: string | null;
}

/** `skjold` er true når økten er startet med «Logg inn med Skjold». Bare da vises ringen for brukeren selv. */
export function createSession(db: Db, userId: string, device?: string | null, skjold = false): string {
  const token = randomKey(32);
  const now = Date.now();
  db.run(
    'INSERT INTO sessions (token_hash, user_id, device_name, skjold, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
    sha256(token), userId, device ? String(device).slice(0, 100) : null, skjold, now, now,
  );
  return token;
}

export function userForToken(db: Db, token: string | undefined): UserRow | undefined {
  if (!token) return undefined;
  const h = sha256(token);
  const u = db.get<UserRow>(
    `SELECT u.*, s.skjold AS session_skjold, s.device_name AS session_device FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.last_seen_at > ? AND u.disabled = 0`,
    h, Date.now() - SESSION_DAYS * 86400_000,
  );
  if (u) db.run('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?', Date.now(), h);
  return u;
}

export function deleteSession(db: Db, token: string) {
  db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
}

export function usedBytes(db: Db, userId: string): number {
  return db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, userId)!.n;
}

/**
 * Det som vises om en bruker (aldri passord-hash).
 * `skjold`: brukeren har Skjold-konto. `skjold_session`: denne økten er startet med «Logg inn med Skjold».
 * `ring` (ring-regelen): for brukeren selv bare i en Skjold-økt; i lister når brukeren har Skjold-konto.
 */
export function publicUser(u: UserRow, self = false) {
  const skjold = Boolean(u.skjold_sub);
  const session = skjold && Boolean(u.session_skjold);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    name: u.name || u.username,
    avatar_url: u.avatar_url,
    role: u.role,
    skjold,
    skjold_session: self ? session : false,
    ring: self ? session : skjold,
  };
}

/** /api/me: brukeren selv, med lagringsplass. */
export function meUser(db: Db, u: UserRow) {
  return {
    ...publicUser(u, true),
    quota_bytes: u.quota_bytes,
    used_bytes: usedBytes(db, u.id),
    has_password: Boolean(u.password_hash),
  };
}

/** Enkel sperre mot gjetting av passord: høyst N forsøk per nøkkel per 15 min. */
export class LoginLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private max = 10, private windowMs = 15 * 60_000) {}
  allow(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      return true;
    }
    h.count += 1;
    return h.count <= this.max;
  }
  reset(key: string) {
    this.hits.delete(key);
  }
}

// ---------- app-passord (WebDAV) ----------
// App-passordene er lange og tilfeldige, så sha256 er nok (og raskt nok til å sjekkes på hver WebDAV-forespørsel).
const APW = 'abcdefghijkmnpqrstuvwxyz23456789';
export function newAppPassword(): string {
  const b = randomBytes(20);
  const s = Array.from(b, (x) => APW[x % APW.length]).join('');
  return s.match(/.{5}/g)!.join('-');
}

const apHash = (pw: string) => sha256(pw.replace(/[\s-]/g, '').toLowerCase());

export function createAppPassword(db: Db, userId: string, name: string) {
  const password = newAppPassword();
  const id = randomUUID();
  const created_at = Date.now();
  db.run('INSERT INTO app_passwords (id, user_id, name, hash, created_at) VALUES (?, ?, ?, ?, ?)', id, userId, name, apHash(password), created_at);
  return { id, name, created_at, last_used_at: null, password };
}

/** Sjekk brukernavn (eller e-post) og app-passord. Gir brukeren, eller undefined. */
export function userForAppPassword(db: Db, login: string, password: string): UserRow | undefined {
  const row = db.get<UserRow & { ap_id: string }>(
    `SELECT u.*, a.id AS ap_id FROM app_passwords a JOIN users u ON u.id = a.user_id
      WHERE a.hash = ? AND (u.username = ? OR lower(u.email) = lower(?)) AND u.disabled = 0`,
    apHash(password), login.toLowerCase(), login,
  );
  if (!row) return undefined;
  db.run('UPDATE app_passwords SET last_used_at = ? WHERE id = ?', Date.now(), row.ap_id);
  return row;
}

/** Signatur for tilgang til en passordbeskyttet delelenke (sendes som ?access=…). */
export function shareAccess(secret: string, token: string, passwordHash: string | null): string {
  return createHmac('sha256', secret).update(`${token}:${passwordHash ?? ''}`).digest('base64url').slice(0, 32);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
