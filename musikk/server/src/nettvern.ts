/**
 * Vern mot SSRF: adresser som brukerne styrer (podkastfeeder og episodene i dem) skal ikke få serveren til å
 * snakke med hjemmenettet (192.168.x, 127.0.0.1, Navidrome, ruteren, metadata-tjenester …).
 *
 * - Bare http og https, ingen brukernavn eller passord i adressen.
 * - Navnet slås opp, og alle adressene må være offentlige.
 * - Omdirigeringer følges for hånd (høyst 5), og hvert steg sjekkes på nytt.
 *
 * Har du feeder på eget nett (f.eks. Audiobookshelf på 192.168.1.20), sett KLANG_TILLAT_LOKALE_FEEDER=1.
 * Merk: oppslaget og koblingen er to steg, så et navn som bytter adresse mellom dem (DNS-rebinding) slipper gjennom.
 */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const blokkert = new BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blokkert.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32]] as const) {
  blokkert.addSubnet(a, p, 'ipv6');
}

/** Er IP-adressen privat, lokal eller reservert? Det som ikke er en IP-adresse, regnes som privat. */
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

const tillatLokaleFraMiljø = () => /^(1|true|ja)$/i.test(process.env.KLANG_TILLAT_LOKALE_FEEDER ?? '');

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
 * fetch som bare henter fra offentlige adresser og sjekker hver omdirigering. Samme form som fetch, så den kan
 * brukes der podkastfeeder og episoder hentes. `redirect` i init overstyres (vi følger selv).
 */
export function lagTryggFetch(o: NettvernValg = {}): typeof fetch {
  const f = o.fetch ?? fetch;
  return (async (input: string | URL | Request, init?: RequestInit) => {
    let url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    for (let hopp = 0; hopp <= 5; hopp++) {
      await sjekkOffentligAdresse(url, o);
      const res = await f(url, { ...init, redirect: 'manual' });
      const til = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!til) return res;
      await res.body?.cancel().catch(() => undefined);
      url = new URL(til, url).href;
    }
    throw new Error('For mange omdirigeringer');
  }) as typeof fetch;
}
