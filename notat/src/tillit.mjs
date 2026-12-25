// Kjennemerket til installasjonens egen sertifikatutsteder (Skjold OS, «sertifikatlåsing»).
// Kjennemerket er SHA-256 over utstedersertifikatet i DER-form. Brukeren sammenligner de første 20 tegnene med det
// nettleseren viser på siden der koden skrives inn. Etter godkjenningen lagres kjennemerket sammen med tilgangen.
// Hvilke adresser som er lokale, og rutene hos Skjold OS, står i innloggingPlassholder.mjs.
// Fila har ingen avhengigheter til nettleseren, så testene kjører den direkte.

// Sertifikatet som bytes. Tar DER som det er, og PEM (tekst mellom BEGIN og END CERTIFICATE) regnet om til DER.
export function derFraSertifikat(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] !== 0x2d) return b;   // DER starter med 0x30. PEM starter med «-----».
  const tekst = String.fromCharCode(...b);
  const m = tekst.match(/-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/);
  if (!m) throw Error('Ikke et sertifikat');
  return Uint8Array.from(atob(m[1].replace(/\s+/g, '')), t => t.charCodeAt(0));
}
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
// 'sha256:<64 hex>' for et utstedersertifikat (DER eller PEM).
export async function kjennemerke(sertifikat, sha256 = b => globalThis.crypto.subtle.digest('SHA-256', b)) {
  const der = derFraSertifikat(sertifikat);
  if (der[0] !== 0x30 || der.length < 64) throw Error('Ikke et sertifikat');
  return 'sha256:' + hex(await sha256(der));
}
export const erPin = pin => typeof pin === 'string' && /^sha256:[0-9a-f]{64}$/.test(pin);
// De første 20 tegnene i grupper på fire, slik brukeren ser dem: «ABCD 1234 …».
export function kort(pin) {
  if (!erPin(pin)) return '';
  return pin.slice(7, 27).toUpperCase().match(/.{4}/g).join(' ');
}
// Feltet «trust» fra serveren. Gir pin når feltet er gyldig, ellers tom tekst (null betyr: ingen egen utsteder).
export function pinFra(trust) {
  const pin = String(trust?.pin ?? '').toLowerCase();
  return erPin(pin) ? pin : '';
}
export const sammeUtsteder = (a, b) => erPin(a) && a === b;
