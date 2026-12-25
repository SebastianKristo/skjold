// Sertifikatlåsing (SKJOLD-SERTIFIKAT-13): ren logikk for kjennemerket til installasjonens utsteder.
// Appen låser seg til utstederen, ikke til serversertifikatet, og bare på lokale adresser.
// Selve kontrollen av sertifikatkjeden må gjøres i plattformkoden. Denne fila avgjør hva som skal gjelde.
// Ingen React Native her, så alt kan testes i Node. Rutene og regelen for lokal adresse står i plassholder.ts.
import { PLASSHOLDER as P } from './plassholder.ts';

export type Tillit = { pin: string; short: string; issuer: string };

const K = new Uint32Array(64);
{
  // De 64 konstantene i SHA-256: brøkdelen av kubikkrota til de første primtallene.
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let prim = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) { prim = false; break; }
    if (prim) K[n++] = (Math.cbrt(p) * 2 ** 32) >>> 0;
  }
}
const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** SHA-256 som 64 heksadesimale tegn. Egen utgave, så utregningen er lik på alle plattformer og i testene. */
export function sha256(data: Uint8Array): string {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const lengde = Math.ceil((data.length + 9) / 64) * 64;
  const buf = new Uint8Array(lengde);
  buf.set(data);
  buf[data.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(lengde - 8, Math.floor((data.length * 8) / 2 ** 32));
  dv.setUint32(lengde - 4, (data.length * 8) >>> 0);
  const w = new Uint32Array(64);
  for (let o = 0; o < lengde; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((x, i) => { h[i] = (h[i] + x) >>> 0; });
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Sertifikatet i DER-form. Tar imot PEM (tekst) eller DER (bytes). Ugyldig innhold gir null. */
export function tilDer(sertifikat: string | Uint8Array): Uint8Array | null {
  if (typeof sertifikat !== 'string') return sertifikat.length > 4 && sertifikat[0] === 0x30 ? sertifikat : null;
  const m = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(sertifikat);
  if (!m) return null;
  const tekst = m[1].replace(/[\s=]/g, '');
  if (!tekst || /[^A-Za-z0-9+/]/.test(tekst)) return null;
  const ut = new Uint8Array(Math.floor((tekst.length * 3) / 4));
  let bits = 0, antall = 0, n = 0;
  for (const tegn of tekst) {
    bits = (bits << 6) | B64.indexOf(tegn);
    antall += 6;
    if (antall >= 8) { antall -= 8; ut[n++] = (bits >> antall) & 0xff; }
  }
  return ut[0] === 0x30 ? ut : null;
}

/** Kjennemerket til et utstedersertifikat: `sha256:<64 hex>` over DER-formen. */
export function kjennemerke(sertifikat: string | Uint8Array): string | null {
  const der = tilDer(sertifikat);
  return der ? 'sha256:' + sha256(der) : null;
}

const gyldigPin = (pin: unknown): pin is string => typeof pin === 'string' && /^sha256:[0-9a-f]{64}$/i.test(pin);

/** De første 20 tegnene i grupper på fire, slik brukeren sammenligner med nettleseren. Tomt når det ikke finnes. */
export function kortKjennemerke(pin: string | null | undefined): string {
  if (!gyldigPin(pin)) return '';
  return pin.slice(7, 27).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** Leser `trust` fra serveren. Null, 404 eller ugyldig innhold betyr «ingen låsing». */
export function lesTillit(svar: unknown): Tillit | null {
  const t = svar as Partial<Tillit> | null | undefined;
  if (!t || !gyldigPin(t.pin)) return null;
  return { pin: t.pin.toLowerCase(), short: kortKjennemerke(t.pin), issuer: typeof t.issuer === 'string' ? t.issuer : P.laas.utsteder };
}

/** Verten i en adresse, uten port. */
function vert(adresse: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]+\]|[^/:?#]+)/i.exec(adresse.trim());
  return m ? m[1] : '';
}

/** Skal denne adressen låses? Bare lokale adresser. På eget domene gjelder vanlig sertifikatkontroll. */
export const skalLaases = (adresse: string) => P.laas.lokal(vert(adresse));

/** Pinnen som skal lagres sammen med adressen og tilgangen. Null betyr at appen oppfører seg som før. */
export function pinForLagring(adresse: string, tillit: Tillit | null): string | null {
  return tillit && skalLaases(adresse) ? tillit.pin : null;
}

export type Dom = 'ulaast' | 'stemmer' | 'stopp';
/**
 * Avgjør om tilkoblingen kan brukes. `utsteder` er kjennemerket plattformkoden regnet ut for utstederen i kjeden.
 * «stopp» betyr: send ingenting og si fra. Det finnes ikke noe «fortsett likevel» uten ny godkjenning med kode.
 */
export function dom(adresse: string, lagretPin: string | null | undefined, utsteder: string | null | undefined): Dom {
  if (!lagretPin || !skalLaases(adresse)) return 'ulaast';
  return gyldigPin(utsteder) && utsteder.toLowerCase() === lagretPin.toLowerCase() ? 'stemmer' : 'stopp';
}

export const LAAS_STOPP = 'Serverens kjennemerke stemmer ikke med det du godkjente. Appen sender ingenting. Koble til på nytt med kode hvis du har byttet server.';
