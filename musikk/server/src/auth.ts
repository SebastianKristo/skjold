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
  /** Skjold-økter: hash av sid fra Skjold Cloud (felles utlogging avslutter økten). */
  ss?: string;
  /** Skjold-økter: når tokenet ble laget (ms). «Logg ut overalt» gjelder tokens laget før. */
  ia?: number;
  /** «lyd»: tokenet gjelder bare for å hente lyd (adressene Lyrion får). Se signLydToken. */
  sc?: 'lyd';
}

function b64(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64url');
}

export function signToken(secret: string, uid: number, tv: number, device?: string, now = Date.now(), skjold = false, sidHash?: string): string {
  const payload: TokenPayload = {
    uid, tv, exp: Math.floor(now / 1000) + TOKEN_DAYS * 86400, dev: device,
    ...(skjold ? { sk: 1 as const, ia: now, ...(sidHash ? { ss: sidHash } : {}) } : {}),
  };
  const body = b64(JSON.stringify(payload));
  const sig = b64(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

/**
 * Token som bare gir lyd: brukes i adressene Lyrion (rommene) får, for de lagres i køen, i Lyrion sin database og
 * vises i Lyrion sitt nettgrensesnitt. Følger token_version (nytt passord eller ny rolle stopper det).
 */
export function signLydToken(secret: string, uid: number, tv: number, now = Date.now()): string {
  const payload: TokenPayload = { uid, tv, exp: Math.floor(now / 1000) + TOKEN_DAYS * 86400, sc: 'lyd' };
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(createHmac('sha256', secret).update(body).digest())}`;
}

/** Adressene et lydtoken gjelder for (bare GET/HEAD): lyd fra kildene, YouTube-lyd og testlyden til Lyrion. */
export const LYD_STIER = /^\/api\/(stream|yt\/lms|outputs\/testlyd)\/[^/?]+(\?|$)/;

/**
 * Hvorfor et token ikke godtas, i klartekst for loggen (aldri selve tokenet): mangler, feil signatur (laget av en
 * annen server eller endret), utløpt eller ødelagt. Null når tokenet er gyldig.
 */
export function tokenGrunn(secret: string, token: string | undefined, now = Date.now()): string | null {
  if (!token) return 'token mangler';
  const [body, sig] = token.split('.');
  if (!body || !sig) return 'ødelagt token';
  const expected = createHmac('sha256', secret).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 'feil signatur (laget av en annen server, eller endret)';
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenPayload;
    if (typeof p.uid !== 'number' || typeof p.tv !== 'number') return 'ødelagt token';
    return p.exp * 1000 > now ? null : 'utløpt';
  } catch {
    return 'ødelagt token';
  }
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

/**
 * Innloggingssperre (samme regel i alle Skjold-tjenestene): per IP + brukernavn.
 * De første `frie` feilene er gratis. Deretter må man vente 1 s, 2 s, 4 s … (dobbelt for hver feil) opp til `maksMs`.
 * Riktig passord (og tofaktorkode) nullstiller. Hver gang en sperre slår inn, logges det (uten passord).
 * Brukernavnet teller også alene (alle IP-er sammen) med fire ganger så mange frie forsøk, fordi
 * X-Forwarded-For kan forfalskes bak en proxy (trustProxy er på). Det stopper også gjetting av tofaktorkoden.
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
}

/** Feilmeldingen når sperren slår inn (429). */
export const sperretMelding = (ms: number) => `For mange forsøk. Vent ${Math.ceil(ms / 1000)} sekunder og prøv igjen.`;

/** Lik sammenligning av to strenger uten at tiden røper hvor de er ulike. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Fjerner tokens fra en adresse før den logges (?t=, ?token=, ?k=, ?code=). */
export function utenTokens(url: string): string {
  return String(url ?? '').replace(/([?&](?:t|token|access_token|api_key|k|code|key|q)=)[^&#]*/gi, '$1…');
}

/**
 * Gjør adressen entydig før ruting: %-koder for vanlige tegn (bokstaver, tall og -._~) skrives som tegnet selv.
 * Ruteren i Fastify dekoder dem uansett, så uten dette ville `/%61pi/users` treffe `/api/users`, mens sjekker
 * som ser på `req.url` (innlogging, adminvakter) ser noe annet. Andre %-koder (som %2F) står urørt.
 */
export function normaliserAdresse(url: string): string {
  const s = String(url ?? '/');
  const i = s.indexOf('?');
  const sti = i < 0 ? s : s.slice(0, i);
  if (!sti.includes('%')) return s;
  return sti.replace(/%([0-9a-fA-F]{2})/g, (m, h: string) => {
    const c = String.fromCharCode(parseInt(h, 16));
    return /[A-Za-z0-9\-._~]/.test(c) ? c : m;
  }) + (i < 0 ? '' : s.slice(i));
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
