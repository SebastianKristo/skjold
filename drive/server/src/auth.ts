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
  /** Tofaktor (TOTP). Hemmeligheten forlater aldri serveren etter oppsettet. */
  totp_secret?: string | null;
  totp_pending?: string | null;
  totp_last?: number;
  totp_recovery?: string | null;
  /** Bare satt for brukeren i forespørselen: om økten er startet med «Logg inn med Skjold». */
  session_skjold?: number;
  session_device?: string | null;
  /** Den offentlige id-en til økten (aldri tokenet). */
  session_pub?: string | null;
  session_method?: string | null;
}

/** Hvordan økten ble startet. Vises under «Påloggede enheter». */
export type Innloggingsmetode = 'passord' | 'passkey' | 'skjold' | 'kode' | 'oppsett';

export interface NyOkt {
  device?: string | null;
  /** Startet med «Logg inn med Skjold». Bare da vises ringen for brukeren selv. */
  skjold?: boolean;
  method?: Innloggingsmetode;
  userAgent?: string | null;
  ip?: string | null;
  /** Skjold-økten (sid i id_token), for felles utlogging. */
  skjoldSid?: string | null;
}

/** Lag en økt. Gir tokenet (vises bare her). Bare sha256 av det lagres, og listene viser en kort offentlig id. */
export function createSession(db: Db, userId: string, o: NyOkt = {}): string {
  const token = randomKey(32);
  const now = Date.now();
  const skjold = Boolean(o.skjold);
  db.run(
    `INSERT INTO sessions (token_hash, user_id, device_name, skjold, created_at, last_seen_at, pub_id, user_agent, ip, method, skjold_sid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sha256(token), userId, o.device ? String(o.device).slice(0, 100) : null, skjold, now, now,
    randomBytes(8).toString('hex'), o.userAgent ? String(o.userAgent).slice(0, 400) : null, maskIp(o.ip),
    o.method ?? (skjold ? 'skjold' : 'passord'), o.skjoldSid ?? null,
  );
  return token;
}

/**
 * Brukeren for et økt-token. `ip` (maskert) og «sist brukt» oppdateres. «Sist brukt» skrives høyst hvert 30. sekund,
 * så hver forespørsel ikke blir en skriving.
 */
export function userForToken(db: Db, token: string | undefined, meta: { ip?: string | null } = {}): UserRow | undefined {
  if (!token) return undefined;
  const h = sha256(token);
  const now = Date.now();
  const u = db.get<UserRow & { s_last: number; s_ip: string | null }>(
    `SELECT u.*, s.skjold AS session_skjold, s.device_name AS session_device, s.pub_id AS session_pub, s.method AS session_method,
            s.last_seen_at AS s_last, s.ip AS s_ip
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.last_seen_at > ? AND u.disabled = 0`,
    h, now - SESSION_DAYS * 86400_000,
  );
  if (!u) return undefined;
  const ip = maskIp(meta.ip);
  if (now - u.s_last > 30_000 || (ip && ip !== u.s_ip)) db.run('UPDATE sessions SET last_seen_at = ?, ip = COALESCE(?, ip) WHERE token_hash = ?', now, ip, h);
  const { s_last: _l, s_ip: _i, ...user } = u;
  return user;
}

export function deleteSession(db: Db, token: string) {
  db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
}

/**
 * IP-en uten siste del, så listen viser omtrent hvor uten å lagre hele adressen: 192.168.1.x og 2001:db8:1::x.
 * Lokale adresser (127.0.0.1, ::1) blir «denne maskinen».
 */
export function maskIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  let a = String(ip).trim();
  if (a.startsWith('::ffff:')) a = a.slice(7);
  if (a === '127.0.0.1' || a === '::1') return 'denne maskinen';
  const v4 = a.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (a.includes(':')) {
    const deler = a.split('%')[0].split(':').filter(Boolean).slice(0, 3);
    return deler.length ? `${deler.join(':')}::x` : null;
  }
  return null;
}

/** Enheten og nettleseren, lest av user-agent og navnet appen sendte. F.eks. «Safari på iPhone» og «Skjold Drive for Mac». */
export function enhetNavn(ua: string | null | undefined, device?: string | null): string {
  const u = String(ua ?? '');
  const d = String(device ?? '').trim();
  const system = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android'
    : /CrOS/.test(u) ? 'Chromebook' : /Mac OS X|Macintosh|Darwin|\(macos\)/.test(u) ? 'Mac' : /Windows|\(windows\)/.test(u) ? 'Windows'
    : /Linux|\(linux\)/.test(u) ? 'Linux' : '';
  // Skjold-appene og andre klienter (synk, WebDAV, kommandolinje).
  if (/Skjold ?Drive|SkjoldDrive|tauri/i.test(u)) {
    if (/Expo|okhttp|CFNetwork|ReactNative/i.test(u) || ['iPhone', 'iPad', 'Android'].includes(system)) return `Skjold Drive for ${system || 'mobil'}`;
    return `Skjold Drive for ${system || 'skrivebordet'}`;
  }
  if (/WebDAV|davfs|DAVx|Microsoft-WebDAV|WebDAVFS|gvfs|rclone|Cyberduck/i.test(u)) return 'WebDAV';
  if (/okhttp|CFNetwork|Expo|ReactNative/i.test(u)) return d && !/^app/.test(d) ? `Skjold Drive (${d})` : `Skjold Drive for ${system || 'mobil'}`;
  const nettleser = /Edg(A|iOS)?\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Firefox|FxiOS/.test(u) ? 'Firefox'
    : /Chrome|CriOS|Chromium/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '';
  if (nettleser) return system ? `${nettleser} på ${system}` : nettleser;
  if (/^curl|^Wget|^node|undici/i.test(u)) return 'Kommandolinje';
  if (d && d !== 'web' && d !== 'oppsett' && !d.startsWith('web (')) return d;
  return system || 'Ukjent enhet';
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
    two_factor: Boolean(u.totp_secret),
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

// ---------- tofaktor (TOTP, RFC 6238: HMAC-SHA1, 30 sekunder, 6 siffer) ----------
// Samme regler som i Skjold Musikk (musikk/server/src/auth.ts). Bare node:crypto.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160 tilfeldige bit, som base32 (det autentiseringsappene leser). */
export const newTotpSecret = () => base32Encode(randomBytes(20));

/** Koden for ett tidssteg (HOTP, RFC 4226). */
export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, '0');
}

/** Tidssteget koden gjelder for (±1 steg for klokkeavvik), eller null. Steg ≤ `after` godtas ikke (samme kode to ganger). */
export function verifyTotp(secret: string, code: string, after = 0, now = Date.now()): number | null {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = Math.floor(now / 30_000);
  for (const step of [cur, cur - 1, cur + 1]) {
    if (step <= after) continue;
    if (timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(c))) return step;
  }
  return null;
}

/** Adressen autentiseringsappene leser fra QR-koden. */
export function totpUri(secret: string, account: string, issuer = 'Skjold Drive'): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Reservekoder for når telefonen er borte: «abcd-efgh», hver kan brukes én gang. Lagres som sha256. */
export function newRecoveryCodes(n = 10): string[] {
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: n }, () => {
    const s = Array.from(randomBytes(8), (x) => alpha[x % alpha.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const hashRecovery = (code: string) => sha256(String(code ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''));

/**
 * Sjekk en kode fra autentiseringsappen eller en reservekode for brukeren, og merk den som brukt.
 * Gir 'totp', 'reserve' eller null (feil kode, eller tofaktor er ikke på).
 */
export function sjekkAndreFaktor(db: Db, userId: string, code: string): 'totp' | 'reserve' | null {
  const u = db.get<Pick<UserRow, 'totp_secret' | 'totp_last' | 'totp_recovery'>>('SELECT totp_secret, totp_last, totp_recovery FROM users WHERE id = ?', userId);
  if (!u?.totp_secret) return null;
  const step = verifyTotp(u.totp_secret, code, u.totp_last ?? 0);
  if (step !== null) {
    // Bare ett vellykket bruk per steg, også når to forespørsler kommer samtidig.
    const r = db.run('UPDATE users SET totp_last = ? WHERE id = ? AND totp_last < ?', step, userId, step);
    return r.changes ? 'totp' : null;
  }
  const ren = String(code ?? '').replace(/[^a-z0-9]/gi, '');
  if (ren.length !== 8) return null;
  const hashes = JSON.parse(u.totp_recovery ?? '[]') as string[];
  const h = hashRecovery(code);
  if (!hashes.some((x) => safeEqual(x, h))) return null;
  const r = db.run('UPDATE users SET totp_recovery = ? WHERE id = ? AND totp_recovery = ?', JSON.stringify(hashes.filter((x) => x !== h)), userId, u.totp_recovery ?? '[]');
  return r.changes ? 'reserve' : null;
}

/** Antall ubrukte reservekoder. */
export const reserveIgjen = (u: Pick<UserRow, 'totp_recovery'>) => (JSON.parse(u.totp_recovery ?? '[]') as string[]).length;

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
