// PLASSHOLDER – alt i denne fila venter på servertråden (kontrakten Skjold-OS/Studio/INNLOGGING.md, punkt 11).
// Tilkoblingen til Skjold Cloud og serverens ruter er ikke bestemt ennå. Til det skjer, står det appen gjør i dag
// her, og bare her: regelen fra Skjold-domenet til adressene, appens tjenesteadresse og port, Skjold-rutene og
// tjenestenavnet. Resten av innloggingslaget og skjermene leser herfra.
// Når servertråden er klar, rettes denne fila. Skjermene skal ikke trenge endringer.
// En tom rute ('') betyr at funksjonen mangler. Da står den som «mangler» i tabellen (FUNKSJONER i innlogging.mjs).

// PLASSHOLDER: navnene Skjold kjenner appen under.
export const APPNAVN = 'Notater';        // i adressen til godkjenningen
export const TJENESTENAVN = 'notat';     // i paringen og i økt-rutene

// PLASSHOLDER: fra domenet brukeren skrev til adressene appen trenger.
// Skjold OS: domenet slik det er skrevet.
export const osAdresse = domene => 'https://' + domene;
// Skjold Cloud: «hjem.» foran domenet, som appen har gjort til nå. Står det alt der, settes det ikke på en gang til.
export const cloudAdresse = domene => 'https://' + (/^hjem\./.test(domene) ? domene : 'hjem.' + domene);
// Appens tjeneste: samme vert som Skjold OS, med appens faste port.
export const TJENESTEPORT = 18181;
export const tjenesteAdresse = os => { const u = new URL(os); u.port = String(TJENESTEPORT); return u.origin; };

// PLASSHOLDER: rutene hos Skjold OS (paringen finnes i dag).
export const OS = Object.freeze({
  parStart: '/api/pair-start',
  parKrav: '/api/pair-claim',
  godkjenning: '/mobil/' + APPNAVN,          // åpnes i nettleseren, med #connect eller #pair-<referanse>
  økt: '/session/' + TJENESTENAVN,           // GET: gjelder tilgangen? DELETE: F9, trekk den tilbake
  tillit: '/api/trust',                      // kjennemerket til installasjonens sertifikatutsteder (404: ingen egen)
  utsteder: '/skjold-ca.crt'                 // utstedersertifikatet
});
// PLASSHOLDER: hva som er en lokal adresse. Bare der låses appen til installasjonens egen sertifikatutsteder.
// På et eget domene gjelder vanlig sertifikatkontroll.
export function erLokalAdresse(adresse) {
  let vert;
  try { vert = new URL(adresse).hostname; } catch { return false; }
  return vert === 'skjold.local' || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){1,2}$/.test(vert);
}
// PLASSHOLDER: rutene hos appens tjeneste (med tilgangen fra paringen).
export const TJENESTE = Object.freeze({ profil: '/api/me', område: '/api/workspace', loggUt: '/studio/logout' });
// PLASSHOLDER: rutene hos Skjold Cloud.
export const CLOUD = Object.freeze({
  finnTjeneste: '/finn-tjeneste',            // F1–F4 og F7 uten serveradresse: finner Notat-serveren på kontoen
  F6: '/inn?soknad=1'                        // Opprett konto: søknad hos Skjold
});
// PLASSHOLDER: Skjold-innloggingen går i dag gjennom appens egen server, i et systemvindu. Metoden velger valget.
// Når Skjold har egne ruter for F2, F3, F4 og F7, settes de inn her.
export const SKJOLD_START = '/api/auth/skjold/start';
// Legger Skjold til en konto på egen server (innstillingene, «Koble til Skjold-konto»).
export const SKJOLD_KOBLE = '/api/auth/skjold/link';
export const METODER = Object.freeze({ F1: '', F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' });
export const SKJOLD = Object.freeze({
  F2: SKJOLD_START, F3: SKJOLD_START, F4: SKJOLD_START, F7: SKJOLD_START,
  F9: OS.økt
});
