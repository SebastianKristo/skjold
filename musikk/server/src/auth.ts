import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Signerte tokens: base64url(payload).base64url(hmac). Ingen eksterne avhengigheter.
// Appen sender tokenet som "Authorization: Bearer …". Lyd- og bildeadresser får det som ?t=…,
// fordi <audio>/<img> ikke kan sette egne headere.
//
// Tokenet inneholder bruker-ID og brukerens «token_version». Når passordet eller rollen endres,
// økes versjonen, og alle gamle tokens for den brukeren slutter å virke.

const TOKEN_DAYS = 365;

export interface TokenPayload {
  uid: number;
  tv: number;
  exp: number; // sekunder
  dev?: string;
  /** 1 når økten ble startet med «Logg inn med Skjold». */
  sk?: 1;
}

function b64(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64url');
}

export function signToken(secret: string, uid: number, tv: number, device?: string, now = Date.now(), skjold = false): string {
  const payload: TokenPayload = { uid, tv, exp: Math.floor(now / 1000) + TOKEN_DAYS * 86400, dev: device, ...(skjold ? { sk: 1 as const } : {}) };
  const body = b64(JSON.stringify(payload));
  const sig = b64(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

/** Returnerer innholdet hvis tokenet er gyldig signert og ikke utløpt. Brukeren sjekkes av kalleren. */
export function readToken(secret: string, token: string | undefined, now = Date.now()): TokenPayload | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenPayload;
    if (typeof p.uid !== 'number' || typeof p.tv !== 'number') return null;
    return p.exp * 1000 > now ? p : null;
  } catch {
    return null;
  }
}

// ---------- passord (scrypt) ----------
const N = 16384;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N });
  return `scrypt$${N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(stored: string, password: string): boolean {
  const [scheme, n, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const got = scryptSync(password ?? '', Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n) });
  return timingSafeEqual(got, expected);
}

/** Krav til nye passord. Returnerer en feilmelding, eller null hvis passordet er greit. */
export function passwordProblem(password: string | undefined): string | null {
  if (!password || password.length < 8) return 'Passordet må være minst 8 tegn';
  if (password.length > 200) return 'Passordet er for langt';
  return null;
}

export function validUsername(name: string | undefined): boolean {
  return Boolean(name && /^[a-zA-Z0-9æøåÆØÅ._-]{2,32}$/.test(name));
}

/** Enkel sperre mot gjetting av passord: maks N forsøk per IP per 15 min. */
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

// ---------- tofaktor (TOTP, RFC 6238: SHA-1, 30 sekunder, 6 siffer) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Gir tidssteget koden gjelder for (±1 steg for klokkeavvik), eller null. Steg ≤ `after` godtas ikke (gjenbruk). */
export function verifyTotp(secret: string, code: string, after = 0, now = Date.now()): number | null {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = Math.floor(now / 30_000);
  for (const step of [cur, cur - 1, cur + 1]) {
    if (step <= after) continue;
    const want = Buffer.from(totpAt(secret, step));
    if (timingSafeEqual(want, Buffer.from(c))) return step;
  }
  return null;
}

export function totpUri(secret: string, account: string, issuer = 'Skjold Klang'): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Engangskoder for når telefonen er borte: «abcd-efgh». Lagres som sha256. */
export function newRecoveryCodes(n = 8): string[] {
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: n }, () => {
    const b = randomBytes(8);
    const s = [...b].map((x) => alpha[x % alpha.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const hashRecovery = (code: string) => createHash('sha256').update(code.trim().toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
