import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { one, type Sql } from './db.js';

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

// ---------- økter ----------
// Tokenet er tilfeldig. Bare sha256 av det lagres, så en lekket database gir ikke innlogging.
const SESSION_DAYS = 365;
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomKey = (bytes = 24) => randomBytes(bytes).toString('base64url');

/** `skjold` er true når økten er startet med «Logg inn med Skjold». Bare da vises ringen. */
export async function createSession(sql: Sql, userId: string, device?: string, skjold = false): Promise<string> {
  const token = randomKey(32);
  await sql.query(
    `INSERT INTO sessions (token_hash, user_id, device, expires_at, skjold) VALUES ($1, $2, $3, now() + ($4 || ' days')::interval, $5)`,
    [sha256(token), userId, device ?? null, String(SESSION_DAYS), skjold],
  );
  return token;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: 'admin' | 'user';
  password_hash: string | null;
  skjold_sub: string | null;
  /** Brukeren har satt et eget profilbilde. Da overskriver ikke Skjold det. */
  avatar_custom: boolean;
  is_disabled: boolean;
  created_at: Date;
  /** Bare satt for brukeren i forespørselen: om økten er startet med «Logg inn med Skjold». */
  session_skjold?: boolean;
}

export async function userForToken(sql: Sql, token: string | undefined): Promise<UserRow | undefined> {
  if (!token) return undefined;
  const u = await one<UserRow>(
    sql,
    `UPDATE sessions s SET last_seen_at = now() FROM users u
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.id = s.user_id AND NOT u.is_disabled
      RETURNING u.*, s.skjold AS session_skjold`,
    [sha256(token)],
  );
  return u;
}

export async function deleteSession(sql: Sql, token: string) {
  await sql.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

/**
 * Det brukeren får se om seg selv (aldri passord-hash).
 * `skjold`: brukeren har Skjold-konto. `skjold_session`: denne økten er startet med «Logg inn med Skjold».
 * `ring`: vis Skjold-ringen rundt profilbildet. For brukeren selv bare i en Skjold-økt.
 * Gi `sessionSkjold` for brukeren selv. Uten den (brukerlister) følger ringen `skjold`.
 */
export function publicUser(u: UserRow, sessionSkjold?: boolean) {
  const skjold = Boolean(u.skjold_sub);
  const session = skjold && Boolean(sessionSkjold ?? u.session_skjold);
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar_url: u.avatar_url,
    role: u.role,
    skjold,
    skjold_session: session,
    ring: sessionSkjold === undefined && u.session_skjold === undefined ? skjold : session,
    has_password: Boolean(u.password_hash),
    is_disabled: u.is_disabled,
    created_at: u.created_at,
  };
}

/** Enkel sperre mot gjetting av passord: høyst N forsøk per IP per 15 min. */
export class LoginLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private max = 10, private windowMs = 15 * 60_000) {}
  allow(ip: string, now = Date.now()): boolean {
    const h = this.hits.get(ip);
    if (!h || h.reset < now) {
      this.hits.set(ip, { count: 1, reset: now + this.windowMs });
      return true;
    }
    h.count += 1;
    return h.count <= this.max;
  }
  reset(ip: string) {
    this.hits.delete(ip);
  }
}

/** Signatur for tilgang til en passordbeskyttet delelenke (sendes som ?access=… på bildeadressene). */
export function shareAccess(secret: string, key: string, passwordHash: string | null): string {
  return createHmac('sha256', secret).update(`${key}:${passwordHash ?? ''}`).digest('base64url').slice(0, 32);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
