/**
 * Henting av bilder fra eksterne adresser (metadata-redigering): bare http(s), bare offentlige adresser
 * (ingen 127.0.0.1, 192.168.x, fc00::, metadata-tjenester …), størrelsesgrense og kun image/*.
 * Adressene sjekkes når navnet slås opp (også etter omdirigeringer), så DNS-triks hjelper ikke.
 *
 * Forhåndsvisninger av kandidatbilder går gjennom Skjold (`/api/images/remote/:sig?u=`) – nettleseren snakker
 * aldri med Jellyfin og trenger ingen nøkkel. Lenkene signeres med en nøkkel som lever så lenge prosessen kjører,
 * så serveren kan ikke brukes som åpen proxy.
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { HttpError } from './misc.js';

export const REMOTE_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

const blocked = new net.BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32]] as const) {
  blocked.addSubnet(a, p, 'ipv6');
}

let allowPrivate = false;
/** Bare for tester: tillat lokale adresser (testserverne lytter på 127.0.0.1). */
export function allowPrivateHostsForTests(on: boolean) {
  allowPrivate = on;
}

/** Er adressen privat / lokal / reservert? */
export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPrivateAddress(mapped[1]!);
  const family = net.isIP(ip);
  if (!family) return true;
  return blocked.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

/** Sjekker formen på en adresse brukeren har skrevet inn (før noe hentes). */
export function parseImageUrl(raw: unknown): URL {
  let u: URL;
  try {
    u = new URL(String(raw ?? '').trim());
  } catch {
    throw new HttpError(400, 'Ugyldig adresse');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, 'Bare http- og https-adresser er tillatt');
  if (u.username || u.password) throw new HttpError(400, 'Adressen kan ikke inneholde brukernavn eller passord');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate) {
    if (net.isIP(host) && isPrivateAddress(host)) throw new HttpError(400, 'Adressen peker til et lokalt eller privat nett');
    if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i.test(host) || !host.includes('.')) {
      throw new HttpError(400, 'Adressen peker til et lokalt eller privat nett');
    }
  }
  return u;
}

/** dns.lookup som nekter private adresser (brukes av http(s).get, så sjekken gjelder adressen som faktisk kobles til). */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...(options as dns.LookupOptions), all: true }, (err, addresses) => {
    if (err) return (callback as any)(err);
    const list = addresses as dns.LookupAddress[];
    const bad = !allowPrivate && list.some((a) => isPrivateAddress(a.address));
    if (bad || !list.length) {
      const e = Object.assign(new Error('Adressen peker til et lokalt eller privat nett'), { code: 'EPRIVATE' });
      return (callback as any)(e);
    }
    if ((options as dns.LookupOptions).all) return (callback as any)(null, list);
    return (callback as any)(null, list[0]!.address, list[0]!.family);
  });
};

export interface FetchedImage {
  bytes: Buffer;
  contentType: string;
}

/** Henter et bilde fra en offentlig adresse. Kaster HttpError(400/502) med norsk melding. */
export async function fetchRemoteImage(raw: string | URL, opts: { maxBytes?: number; timeoutMs?: number } = {}): Promise<FetchedImage> {
  const maxBytes = opts.maxBytes ?? REMOTE_IMAGE_MAX_BYTES;
  const r = await fetchRemoteFile(raw, {
    maxBytes,
    timeoutMs: opts.timeoutMs,
    accept: 'image/*',
    what: 'bildet',
    tooBig: `Bildet er for stort (maks ${Math.round(maxBytes / 1024 / 1024)} MB)`,
    check: (contentType) => (/^image\/(jpeg|jpg|png|webp|gif|avif|bmp)$/.test(contentType) ? null : 'Adressen er ikke et bilde (JPEG, PNG, WebP …)'),
  });
  return { bytes: r.bytes, contentType: r.contentType === 'image/jpg' ? 'image/jpeg' : r.contentType };
}

export interface RemoteFileOptions {
  maxBytes: number;
  /** Tidsavbrudd uten data (ms) */
  timeoutMs?: number;
  /** Lengste tid for hele hentingen (ms) */
  totalMs?: number;
  /** Accept-headeren */
  accept: string;
  /** «bildet», «lydfilen» – brukes i feilmeldingene */
  what: string;
  /** Feilmeldingen når filen er større enn maxBytes */
  tooBig: string;
  /** Sjekker Content-Type (uten parametre, små bokstaver) og den endelige adressen. Gir en feilmelding (400) eller null. */
  check: (contentType: string, url: URL) => string | null;
}

/**
 * Henter en fil fra en offentlig adresse (samme vern som bildene: bare http(s), ingen private adresser, også etter
 * omdirigeringer, størrelsesgrense og tidsavbrudd). Kaster HttpError med norsk melding.
 */
export async function fetchRemoteFile(raw: string | URL, opts: RemoteFileOptions): Promise<{ bytes: Buffer; contentType: string; url: URL }> {
  const { maxBytes, what } = opts;
  let url = typeof raw === 'string' ? parseImageUrl(raw) : raw;
  const deadline = Date.now() + (opts.totalMs ?? 10 * 60_000);
  for (let hop = 0; hop < 4; hop++) {
    const res = await get(url, opts.timeoutMs ?? 20_000, opts.accept, what);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      url = parseImageUrl(new URL(res.headers.location, url).toString());
      continue;
    }
    if (status !== 200) {
      res.resume();
      throw new HttpError(502, `Fikk ikke hentet ${what} (HTTP ${status})`);
    }
    const contentType = String(res.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
    const bad = opts.check(contentType, url);
    if (bad) {
      res.resume();
      throw new HttpError(400, bad);
    }
    const declared = Number(res.headers['content-length'] ?? 0);
    if (declared > maxBytes) {
      res.destroy();
      throw new HttpError(413, opts.tooBig);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        res.destroy();
        reject(new HttpError(504, `Tidsavbrudd ved henting av ${what}`));
      }, Math.max(1, deadline - Date.now()));
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > maxBytes) {
          clearTimeout(timer);
          res.destroy();
          reject(new HttpError(413, opts.tooBig));
        } else chunks.push(c);
      });
      res.on('end', () => {
        clearTimeout(timer);
        resolve();
      });
      res.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    return { bytes: Buffer.concat(chunks), contentType, url };
  }
  throw new HttpError(502, 'For mange omdirigeringer');
}

function get(url: URL, timeoutMs: number, accept: string, what: string): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const rq = mod.get(url, { lookup: safeLookup, timeout: timeoutMs, headers: { 'User-Agent': 'Skjold-Media', Accept: accept }, agent: false }, resolve);
    rq.on('timeout', () => rq.destroy(new HttpError(504, `Tidsavbrudd ved henting av ${what}`)));
    rq.on('error', (e: any) => {
      if (e instanceof HttpError) return reject(e);
      if (e?.code === 'EPRIVATE') return reject(new HttpError(400, 'Adressen peker til et lokalt eller privat nett'));
      reject(new HttpError(502, `Fikk ikke hentet ${what}: ${e?.message ?? e}`));
    });
  });
}

/** Kjenner igjen bildeformatet på de første bytene (opplastinger stoler ikke på Content-Type alene). */
export function sniffImageType(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('ascii'))) return 'image/gif';
  return null;
}

// ---------- Signerte forhåndsvisninger ----------

const key = crypto.randomBytes(32);
const sign = (u: string) => crypto.createHmac('sha256', key).update(u).digest('base64url').slice(0, 32);

/** `/api/images/remote/<sig>?u=<url>` for en adresse serveren selv har levert (kandidater fra metadata-kildene). */
export function remoteThumbUrl(u: string): string {
  return `/api/images/remote/${sign(u)}?u=${encodeURIComponent(u)}`;
}

export function verifyRemoteThumb(sig: string, u: string): boolean {
  const want = Buffer.from(sign(u));
  const got = Buffer.from(String(sig));
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Mindre variant for forhåndsvisning der kilden har faste størrelser (TMDB). */
export function smallerVariant(u: string, kind: string): string {
  const m = u.match(/^(https:\/\/image\.tmdb\.org\/t\/p\/)original(\/.+)$/);
  if (m) return `${m[1]}${kind === 'backdrop' || kind === 'thumb' ? 'w780' : kind === 'logo' ? 'w500' : 'w342'}${m[2]}`;
  const f = u.match(/^(https?:\/\/assets\.fanart\.tv\/)fanart(\/.+)$/);
  if (f) return `${f[1]}preview${f[2]}`;
  return u;
}
