/**
 * Vern mot SSRF: adresser som brukerne styrer (podkastfeeder og episodene i dem) skal ikke få serveren til å
 * snakke med hjemmenettet (192.168.x, 127.0.0.1, Navidrome, ruteren, metadata-tjenester …).
 *
 * - Bare http og https, ingen brukernavn eller passord i adressen.
 * - Navnet slås opp, og alle adressene må være offentlige.
 * - Omdirigeringer følges for hånd (høyst 5), og hvert steg sjekkes på nytt.
 *
 * - Adressen sjekkes også ved selve tilkoblingen (egen `lookup` til http/https). Da hjelper det ikke å la navnet
 *   bytte adresse mellom sjekken og koblingen (DNS-rebinding): det er den sjekkede adressen det kobles til.
 *
 * Har du feeder på eget nett (f.eks. Audiobookshelf på 192.168.1.20), sett KLANG_TILLAT_LOKALE_FEEDER=1.
 */
import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';

const blokkert = new BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blokkert.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32]] as const) {
  blokkert.addSubnet(a, p, 'ipv6');
}

/**
 * Er IP-adressen privat, lokal eller reservert? Det som ikke er en IP-adresse, regnes som privat.
 * IPv4 pakket i IPv6 (::ffff:a9fe:a9fe = 169.254.169.254) sjekkes som IPv4 (BlockList gjør det for heksform).
 */
export function erPrivatAdresse(ip: string): boolean {
  const ip4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (ip4) return erPrivatAdresse(ip4[1]!);
  const fam = isIP(ip);
  if (!fam) return true;
  return blokkert.check(ip, fam === 4 ? 'ipv4' : 'ipv6');
}

export class LokalAdresseFeil extends Error {
  constructor(melding = 'Adressen peker til et lokalt eller privat nett') { super(melding); }
}

type Oppslag = (vert: string) => Promise<string[]>;
const dnsOppslag: Oppslag = async (vert) => (await lookup(vert, { all: true })).map((a) => a.address);

export interface NettvernValg {
  /** Tillat private adresser (KLANG_TILLAT_LOKALE_FEEDER=1). */
  tillatLokale?: boolean;
  /** Byttes ut i tester. */
  oppslag?: Oppslag;
  fetch?: typeof fetch;
}

export const tillatLokaleFraMiljø = () => /^(1|true|ja)$/i.test(process.env.KLANG_TILLAT_LOKALE_FEEDER ?? '');

/** Sjekker at adressen er http(s) og peker til offentlige adresser. Kaster LokalAdresseFeil ellers. */
export async function sjekkOffentligAdresse(raw: string, o: NettvernValg = {}): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new LokalAdresseFeil('Ugyldig adresse'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new LokalAdresseFeil('Bare http- og https-adresser er tillatt');
  if (u.username || u.password) throw new LokalAdresseFeil('Adressen kan ikke inneholde brukernavn eller passord');
  if (o.tillatLokale ?? tillatLokaleFraMiljø()) return u;
  const vert = u.hostname.replace(/^\[|\]$/g, '');
  const adresser = isIP(vert) ? [vert] : await (o.oppslag ?? dnsOppslag)(vert).catch(() => [] as string[]);
  if (!adresser.length) throw new LokalAdresseFeil(`Fant ikke ${vert}`);
  if (adresser.some(erPrivatAdresse)) throw new LokalAdresseFeil();
  return u;
}

/**
 * Oppslag til http, https og net som bare gir videre offentlige adresser. Brukes ved selve tilkoblingen, så
 * adressen som sjekkes er den det kobles til. Private adresser gir LokalAdresseFeil.
 */
export function lagTryggOppslag(o: NettvernValg = {}): LookupFunction {
  return (vert, valg, cb) => {
    const svar = cb as (err: Error | null, adresse?: string | LookupAddress[], familie?: number) => void;
    const alle = !!valg?.all;
    const fam = valg?.family === 4 || valg?.family === 'IPv4' ? 4 : valg?.family === 6 || valg?.family === 'IPv6' ? 6 : 0;
    const vertUtenKlammer = vert.replace(/^\[|\]$/g, '');
    const liste = isIP(vertUtenKlammer) ? Promise.resolve([vertUtenKlammer]) : (o.oppslag ?? dnsOppslag)(vertUtenKlammer);
    liste.then(
      (adresser) => {
        const l = adresser.filter((a) => isIP(a) && (!fam || isIP(a) === fam));
        process.nextTick(() => {
          if (!l.length) return svar(Object.assign(new Error(`Fant ikke ${vert}`), { code: 'ENOTFOUND' }));
          if (l.some(erPrivatAdresse)) return svar(new LokalAdresseFeil());
          const ut = l.map((a) => ({ address: a, family: isIP(a) }));
          return alle ? svar(null, ut) : svar(null, ut[0]!.address, ut[0]!.family);
        });
      },
      (e: Error) => process.nextTick(() => svar(e)),
    );
  };
}

const UTEN_KROPP = new Set([101, 103, 204, 205, 304]);

/**
 * Én forespørsel (ingen omdirigeringer) med node:http/https og et eget oppslag. Gir en vanlig Response, så den kan
 * brukes der fetch ble brukt. Komprimerte svar pakkes ut (og da fjernes content-encoding og content-length).
 * Feil i oppslaget (LokalAdresseFeil) kastes som de er; andre nettfeil som TypeError('fetch failed'), slik fetch gjør.
 */
export async function hentMedOppslag(url: string, init: RequestInit | undefined, oppslag: LookupFunction): Promise<Response> {
  const rq = new Request(url, { ...init, redirect: 'manual' });
  const kropp = rq.body ? Buffer.from(await rq.arrayBuffer()) : undefined;
  const headers: Record<string, string> = {};
  rq.headers.forEach((v, k) => { headers[k] = v; });
  headers['accept-encoding'] ??= 'gzip, deflate, br';
  headers['user-agent'] ??= 'node';
  if (kropp) headers['content-length'] = String(kropp.length);
  const u = new URL(rq.url);
  const signal = init?.signal ?? undefined;
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return reject(new LokalAdresseFeil('Bare http- og https-adresser er tillatt'));
    const req = mod.request(u, { method: rq.method, headers, lookup: oppslag, agent: false }, (res) => {
      const status = res.statusCode ?? 502;
      const h = new Headers();
      for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
        try { h.append(res.rawHeaders[i]!, res.rawHeaders[i + 1]!); } catch { /* ugyldig header: hopp over */ }
      }
      const tom = rq.method === 'HEAD' || UTEN_KROPP.has(status);
      let strøm: Readable = res;
      const enc = (h.get('content-encoding') ?? '').trim().toLowerCase();
      if (!tom && ['gzip', 'x-gzip', 'deflate', 'br'].includes(enc)) {
        const z = enc === 'br' ? zlib.createBrotliDecompress() : zlib.createUnzip();
        res.on('error', (e) => z.destroy(e));
        strøm = res.pipe(z);
        h.delete('content-encoding');
        h.delete('content-length');
      }
      if (tom) res.resume();
      let svar: Response;
      try {
        svar = new Response(tom ? null : (Readable.toWeb(strøm) as unknown as ReadableStream<Uint8Array>), { status, headers: h });
      } catch (e) {
        res.destroy();
        return reject(new TypeError('fetch failed', { cause: e }));
      }
      Object.defineProperty(svar, 'url', { value: u.href });
      resolve(svar);
    });
    const avbryt = () => req.destroy(signal?.reason);
    signal?.addEventListener('abort', avbryt, { once: true });
    req.on('close', () => signal?.removeEventListener('abort', avbryt));
    req.on('error', (e) => {
      if (e instanceof LokalAdresseFeil) return reject(e);
      if (signal?.aborted) return reject(signal.reason);
      reject(new TypeError('fetch failed', { cause: e }));
    });
    req.end(kropp);
  });
}

/**
 * fetch som bare henter fra offentlige adresser og sjekker hver omdirigering. Samme form som fetch, så den kan
 * brukes der podkastfeeder og episoder hentes. `redirect` i init overstyres (vi følger selv).
 * Adressen sjekkes både før hentingen (tydelig feilmelding) og ved selve tilkoblingen (DNS-rebinding).
 */
export function lagTryggFetch(o: NettvernValg = {}): typeof fetch {
  const oppslag = lagTryggOppslag(o);
  return (async (input: string | URL | Request, init?: RequestInit) => {
    let url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const lokale = o.tillatLokale ?? tillatLokaleFraMiljø();
    for (let hopp = 0; hopp <= 5; hopp++) {
      await sjekkOffentligAdresse(url, o);
      const res = o.fetch ? await o.fetch(url, { ...init, redirect: 'manual' })
        : lokale ? await fetch(url, { ...init, redirect: 'manual' })
          : await hentMedOppslag(url, init, oppslag);
      const til = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!til) return res;
      await res.body?.cancel().catch(() => undefined);
      url = new URL(til, url).href;
    }
    throw new Error('For mange omdirigeringer');
  }) as typeof fetch;
}
