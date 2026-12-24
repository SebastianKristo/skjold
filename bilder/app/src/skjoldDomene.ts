// Skjold-domenet (kontraktens punkt 5): domenet til Skjold OS-installasjonen brukeren hører til.
// Ren logikk uten React Native. Testet i test/skjoldDomene.test.ts.
//
// Brukeren skriver ett domene, og appen har én lagret verdi: domenet slik brukeren skrev det. Verdien deles mellom
// Skjold-appene på enheten, så domenet skrives én gang. Adressene regnes ut i src/innloggingPlassholder.ts.

/** Nøkkelen i det delte lageret. Den samme som Skjold-appene alt bruker, så apper på ulik versjon leser samme verdi. */
export const NOKKEL = 'skjold.installasjon.v1';

/**
 * Domenet slik det lagres: små bokstaver, uten https:// og uten sti. Null når det ikke er et domene.
 * Samme regel som de andre Skjold-appene, så verdien kan leses av alle.
 */
export function skjoldAdresse(tekst: string): string | null {
  const d = tekst.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '');
  return d.length <= 248 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d) ? d : null;
}
