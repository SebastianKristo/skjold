import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { one, type Sql } from './db.js';
import { quotaNumber } from './kvote.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;

// ---------- passord (scrypt) ----------
const N = 16384;

/** `n` er kostnaden til scrypt og lagres i hashen: 2^14 for kontoen, 2^15 for koden til en låst mappe (folders.ts). */
export async function hashPassword(password: string, n = N): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32, { N: n, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${n}$${salt.toString('base64')}$${hash.toString('base64')}`;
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
/** `skjoldSid`: Skjold-økten (sid i id_token) for felles utlogging. */
export async function createSession(sql: Sql, userId: string, device?: string, skjold = false, skjoldSid?: string): Promise<string> {
  const token = randomKey(32);
  await sql.query(
    `INSERT INTO sessions (token_hash, user_id, device, expires_at, skjold, skjold_sid) VALUES ($1, $2, $3, now() + ($4 || ' days')::interval, $5, $6)`,
    [sha256(token), userId, device ?? null, String(SESSION_DAYS), skjold, skjoldSid ?? null],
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
  /** Lagringsgrensen i byte (Postgres gir bigint som tekst). NULL = ingen grense. */
  quota_bytes: string | number | null;
  /** Tofaktor (tofaktor.ts). Hemmeligheten er kryptert og sendes aldri ut. */
  totp_secret?: string | null;
  totp_pending?: string | null;
  totp_last?: string | number;
  totp_recovery?: string[];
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
    two_factor: Boolean(u.totp_secret),
    is_disabled: u.is_disabled,
    quota_bytes: quotaNumber(u.quota_bytes),
    created_at: u.created_at,
  };
}

/**
 * Sperre mot gjetting av passord (samme regel i alle Skjold-tjenestene): per IP + brukernavn (e-post her).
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

/** En hash å sjekke mot når brukeren ikke finnes, så svartiden ikke røper om e-posten finnes. */
let dummyHash: Promise<string> | null = null;
export const ukjentBrukerHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

/** Bare en sti på denne serveren. «//vert» og «/\\vert» er adresser til andre sider (nettleserne leser \\ som /). */
export const safeReturn = (v: unknown, fallback = '/') =>
  typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !/[\\\u0000-\u001f]/.test(v) ? v : fallback;

/** Signatur for tilgang til en passordbeskyttet delelenke (sendes som ?access=… på bildeadressene). */
export function shareAccess(secret: string, key: string, passwordHash: string | null): string {
  return createHmac('sha256', secret).update(`${key}:${passwordHash ?? ''}`).digest('base64url').slice(0, 32);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
