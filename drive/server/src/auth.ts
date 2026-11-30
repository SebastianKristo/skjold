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

/**
 * Sperre mot gjetting av passord (samme regel i alle Skjold-tjenestene): per IP + brukernavn.
 * De første `frie` feilene er gratis. Deretter må man vente 1 s, 2 s, 4 s … (dobbelt for hver feil) opp til `maksMs`.
 * Riktig passord nullstiller. Hver gang en sperre slår inn, logges det (uten passord).
 * Brukernavnet teller også alene (alle IP-er sammen) med fire ganger så mange frie forsøk, fordi
 * X-Forwarded-For kan forfalskes bak en proxy.
 */
export class Innloggingssperre {
  private feil = new Map<string, { n: number; til: number; sist: number }>();
  private readonly frie: number;
  private readonly grunnMs: number;
  private readonly maksMs: number;
  private readonly glemMs: number;
  constructor(private o: { frie?: number; grunnMs?: number; maksMs?: number; glemMs?: number; logg?: (m: string) => void; hva?: string } = {}) {
    this.frie = o.frie ?? 5;
    this.grunnMs = o.grunnMs ?? 1000;
    this.maksMs = o.maksMs ?? 15 * 60_000;
    this.glemMs = o.glemMs ?? 24 * 3600_000;
  }

  private nøkler(ip: string, bruker: string): [string, number][] {
    const b = String(bruker ?? '').trim().toLowerCase().slice(0, 200);
    return [[`ip:${ip}|${b}`, this.frie], [`b:${b}`, this.frie * 4]];
  }

  /** Millisekunder til neste forsøk er lov (0 = nå). */
  vent(ip: string, bruker: string, nå = Date.now()): number {
    let ms = 0;
    for (const [k] of this.nøkler(ip, bruker)) {
      const f = this.feil.get(k);
      if (f && f.til > nå) ms = Math.max(ms, f.til - nå);
    }
    return ms;
  }

  /** Et feil passord. Gir ventetiden som nå gjelder. */
  feilet(ip: string, bruker: string, nå = Date.now()): number {
    if (this.feil.size > 50_000) for (const [k, f] of this.feil) if (nå - f.sist > this.glemMs) this.feil.delete(k);
    let ms = 0;
    for (const [k, frie] of this.nøkler(ip, bruker)) {
      const g = this.feil.get(k);
      const n = (g && nå - g.sist < this.glemMs ? g.n : 0) + 1;
      const vent = n > frie ? Math.min(this.maksMs, this.grunnMs * 2 ** Math.min(30, n - frie - 1)) : 0;
      this.feil.set(k, { n, til: nå + vent, sist: nå });
      ms = Math.max(ms, vent);
    }
    if (ms > 0) this.o.logg?.(`Innloggingssperre${this.o.hva ? ` (${this.o.hva})` : ''}: ${JSON.stringify(String(bruker ?? '').slice(0, 100))} fra ${ip} må vente ${Math.ceil(ms / 1000)} s etter for mange feil`);
    return ms;
  }

  /** Riktig passord: glem feilene for denne IP-en og brukeren. */
  lyktes(ip: string, bruker: string) {
    for (const [k] of this.nøkler(ip, bruker)) this.feil.delete(k);
  }

  /** Nytt passord (tilbakestilt): glem alle feilene for brukeren, fra alle IP-er. */
  nullstill(bruker: string) {
    const b = String(bruker ?? '').trim().toLowerCase().slice(0, 200);
    if (!b) return;
    for (const k of [...this.feil.keys()]) if (k === `b:${b}` || (k.startsWith('ip:') && k.endsWith(`|${b}`))) this.feil.delete(k);
  }
}

/** Feilmeldingen når sperren slår inn (429). */
export const sperretMelding = (ms: number) => `For mange forsøk. Vent ${Math.ceil(ms / 1000)} sekunder og prøv igjen.`;

/** En hash å sjekke mot når brukeren ikke finnes, så svartiden ikke røper om brukernavnet finnes. */
let dummyHash: Promise<string> | null = null;
export const ukjentBrukerHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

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
