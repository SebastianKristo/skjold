// Kjennemerket til serverens sertifikatutsteder (Skjold-OS/beta2/SAMARBEID.md, 25. desember: sertifikatlåsing).
// Ren logikk uten React Native. Testet i test/sertifikat.test.ts.
//
// Kjennemerket er SHA-256 over utstedersertifikatet i DER-form. Appen låser seg til utstederen, ikke til
// serversertifikatet, som fornyes. Låsingen gjelder bare lokale adresser (regelen står i plassholderfila).

export interface Trust { pin: string; short: string }

/** Svaret fra GET /api/trust, eller feltet «trust» fra paringen. Null når serveren ikke har egen utsteder. */
export function gyldigTrust(o: unknown): Trust | null {
  const t = o as { pin?: unknown; short?: unknown } | null;
  if (!t || typeof t.pin !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(t.pin)) return null;
  return { pin: t.pin, short: typeof t.short === 'string' ? t.short : kort(t.pin) };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Sertifikatet i DER-form. Fila kan være DER eller PEM (tekst med BEGIN CERTIFICATE). Null når den er ingen av delene. */
export function derFra(fil: Uint8Array): Uint8Array | null {
  if (fil.length > 16 && fil[0] === 0x30) return fil;
  let tekst = '';
  for (let i = 0; i < Math.min(fil.length, 65536); i++) tekst += String.fromCharCode(fil[i]!);
  const m = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/.exec(tekst);
  if (!m) return null;
  const b = m[1]!.replace(/[\s=]/g, '');
  const ut = new Uint8Array(Math.floor(b.length * 3 / 4));
  let bits = 0, antall = 0, n = 0;
  for (const tegn of b) {
    bits = (bits << 6) | B64.indexOf(tegn);
    antall += 6;
    if (antall >= 8) { antall -= 8; ut[n++] = (bits >> antall) & 255; }
  }
  return ut[0] === 0x30 ? ut.subarray(0, n) : null;
}

/** Kjennemerket for et utstedersertifikat. `sha256` kommer fra plattformen (expo-crypto i appen). */
export async function kjennemerke(fil: Uint8Array, sha256: (data: Uint8Array) => Promise<ArrayBuffer>): Promise<string | null> {
  const der = derFra(fil);
  if (!der) return null;
  const sum = new Uint8Array(await sha256(der));
  return 'sha256:' + [...sum].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** De første 20 tegnene i grupper på fire, slik nettleseren viser dem: «ABCD 1234 …». */
export function kort(pin: string): string {
  return pin.replace(/^sha256:/, '').slice(0, 20).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** Er utstederen den samme som appen låste seg til? Uten lagret kjennemerke er det ingenting å sammenligne med. */
export function likUtsteder(lagret: string | null | undefined, sett: string | null | undefined): boolean {
  return !lagret || lagret === sett;
}
