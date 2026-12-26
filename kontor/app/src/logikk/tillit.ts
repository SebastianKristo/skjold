// Serverens kjennemerke (sertifikatlåsing, Skjold-OS/beta2/SAMARBEID.md 25. desember). Ren TypeScript uten React
// Native. Kjennemerket er SHA-256 over installasjonens utstedersertifikat i DER-form. Appen låser seg til utstederen,
// ikke til serversertifikatet (det fornyes). Hvilke adresser som er lokale, og rutene, står i
// src/innlogging/plassholder.ts.

export interface Tillit {
  /** «sha256:» og 64 heksadesimale tegn. */
  pin: string;
}

const PIN = /^sha256:[0-9a-f]{64}$/;

/** `trust` fra serveren, kontrollert. Null når serveren ikke har egen utsteder, eller svaret ikke har riktig form. */
export function gyldigTillit(svar: unknown): Tillit | null {
  const s = svar as { pin?: unknown } | null | undefined;
  return s && typeof s === 'object' && typeof s.pin === 'string' && PIN.test(s.pin) ? { pin: s.pin } : null;
}

/** Sertifikatet i DER-form. Fila kan være DER (binær) eller PEM (tekst med base64 mellom BEGIN og END). */
export function derFra(bytes: Uint8Array): Uint8Array {
  let tekst = '';
  for (let i = 0; i < Math.min(bytes.length, 64); i++) tekst += String.fromCharCode(bytes[i]!);
  if (!tekst.includes('-----BEGIN')) return bytes;
  let alt = '';
  for (let i = 0; i < bytes.length; i++) alt += String.fromCharCode(bytes[i]!);
  const m = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/.exec(alt);
  if (!m) return new Uint8Array();
  const b64 = m[1]!.replace(/\s+/g, '');
  const tegn = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const ut: number[] = [];
  let buffer = 0, biter = 0;
  for (const c of b64) {
    if (c === '=') break;
    buffer = (buffer << 6) | tegn.indexOf(c);
    biter += 6;
    if (biter >= 8) { biter -= 8; ut.push((buffer >> biter) & 0xff); }
  }
  return new Uint8Array(ut);
}

/** pin for et utstedersertifikat. `sha256` gir heksadesimal SHA-256 (expo-crypto i appen, node:crypto i testene). */
export async function pinFraSertifikat(fil: Uint8Array, sha256: (der: Uint8Array) => Promise<string> | string): Promise<string | null> {
  const der = derFra(fil);
  // Et DER-sertifikat er en SEQUENCE (0x30).
  if (der.length < 64 || der[0] !== 0x30) return null;
  const hex = (await sha256(der)).toLowerCase();
  return /^[0-9a-f]{64}$/.test(hex) ? 'sha256:' + hex : null;
}

/** Det brukeren sammenligner med nettleseren: de første 20 tegnene, store bokstaver, i grupper på fire. */
export function kjennemerke(pin: string): string {
  if (!PIN.test(pin)) return '';
  return pin.slice(7, 27).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * Stemmer utstederen serveren oppgir nå, med den appen låste seg til?
 *   'lik'    samme utsteder
 *   'ulik'   en annen utsteder, eller serveren har ikke lenger en: stopp og be om ny godkjenning med kode
 *   'ingen'  appen er ikke låst til noen utsteder (offentlig adresse, eller serveren hadde ingen da du koblet til)
 */
export function sammeUtsteder(lagret: string | null | undefined, nå: Tillit | null): 'lik' | 'ulik' | 'ingen' {
  if (!lagret) return 'ingen';
  return nå && nå.pin === lagret ? 'lik' : 'ulik';
}
