// PLASSHOLDER · Skjold Huske. Alt her venter på servertråden (INNLOGGING.md 0.4, punkt 11).
// Adresseregler, port, tjenestenavn og Skjold-ruter står bare i denne filen. Resten av innloggingslaget og
// skjermene leser herfra, så en endring fra servertråden gjøres her uten å røre skjermene.
// En tom rute betyr at funksjonen står som «mangler» i tabellen i innloggingKontrakt.ts.

/** PLASSHOLDER: tjenestenavnet paringen sender, og navnet i adressen til godkjenningen. */
export const TJENESTE = 'huske'
export const APPNAVN = 'Huske'

/** PLASSHOLDER: porten til Huske-inngangen på Skjold OS, til serveren kan oppgi adressen. */
export const PORT = 18383

/** PLASSHOLDER: Skjold Cloud ligger på «hjem.» foran domenet, slik appen har gjort til nå. */
export function skjoldCloud(domene: string) {
  return 'https://hjem.' + domene
}

/**
 * PLASSHOLDER: Skjold OS. Appen har til nå fått denne adressen skrevet inn for seg. Med ett domenefelt
 * brukes domenet uendret til servertråden har bestemt formen.
 */
export function skjoldOS(domene: string) {
  return 'https://' + domene
}

/** PLASSHOLDER: Huske-inngangen ligger på samme vert som Skjold OS, med fast port. */
export function tjenesteAdresse(os: string) {
  return os.replace(/:\d+$/, '') + ':' + PORT
}

/** Skjold OS-adressen en lagret tjenesteadresse hører til. Brukes når tilgangen trekkes tilbake. */
export function osFraTjeneste(tjeneste: string) {
  return tjeneste.replace(/:\d+$/, '')
}

/** PLASSHOLDER: rutene appen kaller i dag. */
export const RUTER = {
  /** F1: Skjold Cloud finner serveren til kontoen. */
  finn: '/finn-tjeneste',
  /** F1–F4 og F7: innlogging gjennom Huske-serveren, i systemnettleser. */
  start: '/api/auth/skjold/start',
  bytte: '/api/auth/token',
  /** F6: søknad om konto hos Skjold Cloud. */
  konto: '/inn?soknad=1',
  /** F9: tilbaketrekking hos Skjold OS (DELETE) og utlogging på egen server. */
  okt: '/session/' + TJENESTE,
  utEgen: '/finans/api/auth/logout',
  /** Paring med Skjold OS. */
  parStart: '/api/pair-start',
  parHent: '/api/pair-claim',
  godkjenn: '/mobil/' + APPNAVN,
  meg: '/api/me',
  /** V1: Huske-serveren sier hvem den er. */
  oppdag: '/api/discovery',
} as const

/** PLASSHOLDER: metodene F2, F3, F4 og F7 sender til innloggingen. Tom verdi = funksjonen mangler. */
export const METODE = { F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' } as const

/**
 * PLASSHOLDER: profilbilde godtas fra egen server og fra denne ene verten hos Skjold Cloud.
 * Servertråden må gi en regel som følger brukerens domene.
 */
export const BILDE = /^https:\/\/hjem\.skjold-lab\.com\/oauth\/bilde\/[a-zA-Z0-9_%~-]+(?:\?v=[a-f0-9]{1,64})?$/
