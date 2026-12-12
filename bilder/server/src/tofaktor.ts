import type { Sql } from './db.js';
import type { UserRow } from './auth.js';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Tofaktor med kode (TOTP, RFC 6238: SHA-1, 30 sekunder, 6 sifre) for innlogging med e-post og passord. Samme mønster
 * som Skjold Musikk (`musikk/server/src/auth.ts`). Bare node:crypto.
 *
 * Hemmeligheten lagres kryptert (AES-256-GCM med en nøkkel fra serverens hemmelighet) og sendes aldri ut igjen etter
 * oppsettet. Reservekodene lagres bare som sha256. «Logg inn med Skjold» har sin egen tofaktor hos Skjold Cloud.
 */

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

export const nyTotpHemmelighet = () => base32Encode(randomBytes(20));

export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Tidssteget koden gjelder for (±1 steg for klokkeavvik), eller null. Steg ≤ `etter` godtas ikke (samme kode to ganger). */
export function sjekkTotp(secret: string, code: string, etter = 0, nå = Date.now()): number | null {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = Math.floor(nå / 30_000);
  for (const step of [cur, cur - 1, cur + 1]) {
    if (step <= etter) continue;
    if (timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(c))) return step;
  }
  return null;
}

export function totpUri(secret: string, konto: string, issuer = 'Skjold Bilder'): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${konto}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Reservekoder for når telefonen er borte: «abcd-efgh», hver kan brukes én gang. */
export function nyeReservekoder(n = 10): string[] {
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: n }, () => {
    const s = [...randomBytes(8)].map((x) => alpha[x % alpha.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const hashReservekode = (code: string) => createHash('sha256').update(String(code ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');

/** Ser koden ut som en reservekode (8 bokstaver/tall, med eller uten bindestrek)? */
export const erReservekode = (code: string) => /^[a-z0-9]{4}-?[a-z0-9]{4}$/i.test(String(code ?? '').trim());

/** Kryptering av TOTP-hemmeligheten i databasen. */
export class TotpLager {
  private readonly key: Buffer;
  constructor(secret: string) {
    this.key = createHash('sha256').update(`skjold-totp|${secret}`).digest();
  }

  krypter(s: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([c.update(s, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  }

  dekrypter(s: string | null | undefined): string | null {
    const [v, iv, tag, data] = String(s ?? '').split('.');
    if (v !== 'v1' || !iv || !tag || !data) return null;
    try {
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
      d.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}

/**
 * Sjekk andre faktor for brukeren: en kode fra autentiseringsappen (ikke en som alt er brukt), eller en reservekode
 * (som da er brukt opp). Gir hvilken det var, eller null.
 */
export async function sjekkAndreFaktor(sql: Sql, lager: TotpLager, u: UserRow, code: unknown): Promise<'totp' | 'reserve' | null> {
  const c = String(code ?? '').trim();
  if (!c || !u.totp_secret) return null;
  const secret = lager.dekrypter(u.totp_secret);
  if (secret && /^\d[\d\s]*$/.test(c)) {
    const step = sjekkTotp(secret, c, Number(u.totp_last ?? 0));
    if (step === null) return null;
    // Bare én innlogging per kode, også når to forespørsler kommer samtidig.
    const r = await sql.query('UPDATE users SET totp_last = $2 WHERE id = $1 AND totp_last < $2 RETURNING id', [u.id, step]);
    return r.length ? 'totp' : null;
  }
  if (!erReservekode(c)) return null;
  const r = await sql.query(
    'UPDATE users SET totp_recovery = array_remove(totp_recovery, $2) WHERE id = $1 AND $2 = ANY(totp_recovery) RETURNING id',
    [u.id, hashReservekode(c)],
  );
  return r.length ? 'reserve' : null;
}
