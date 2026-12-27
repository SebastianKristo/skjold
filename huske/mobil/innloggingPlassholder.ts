// PLASSHOLDER · Skjold Huske. Alt her venter på servertråden (INNLOGGING.md 0.4, punkt 11).
// Adresseregler, port, tjenestenavn og Skjold-ruter står bare i denne filen. Resten av innloggingslaget og
// skjermene leser herfra, så en endring fra servertråden gjøres her uten å røre skjermene.
// En tom rute betyr at funksjonen står som «mangler» i tabellen i innloggingKontrakt.ts.

/** PLASSHOLDER: tjenestenavnet paringen sender, og navnet i adressen til godkjenningen. */
export const TJENESTE = 'huske'
export const APPNAVN = 'Huske'

/** Porten til Huske på eldre Skjold OS, som ikke oppgir adressen selv. */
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

/**
 * Skjold OS ligger på domenet slik det er skrevet, eller på «sky.» foran det (servertråden, SKJOLD-DOMENE-23).
 * null når «sky.» ikke er aktuelt.
 */
export function skySkjoldOS(domene: string) {
  return domene.startsWith('sky.') || lokalAdresse(domene) ? null : 'https://sky.' + domene
}

/** Er Skjold OS nådd på hjemmenettet? Da er den lokale adressen til tjenesten best. */
export function lokalAdresse(adresse: string) {
  const vert = adresse.replace(/^https?:\/\//i, '').replace(/[:/].*$/, '').toLowerCase()
  return /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(vert) || vert === 'localhost' || /\.(?:local|lan|home|internal|home\.arpa)$/.test(vert)
}

/**
 * Adressen til Huske kommer i svaret fra paringen: local på hjemmenettet, external utenfra. Appen gjetter ikke
 * når Skjold OS har svart. Bare eldre servere mangler feltet. Der ligger Huske på samme vert, med fast port.
 * Gir «ingen-tjeneste» når Skjold OS ikke har noen adresse, og «ugyldig-svar» når adressen ikke er ren HTTPS.
 */
export function tjenesteAdresse(os: string, adresser?: unknown): { adresse: string } | { feil: 'ingen-tjeneste' | 'ugyldig-svar' } {
  if (adresser == null) return { adresse: os.replace(/:\d+$/, '') + ':' + PORT }
  if (typeof adresser !== 'object') return { feil: 'ugyldig-svar' }
  const { local, external } = adresser as { local?: unknown; external?: unknown }
  const valgt = (lokalAdresse(os) ? local || external : external || local) || ''
  if (valgt === '') return { feil: 'ingen-tjeneste' }
  if (typeof valgt !== 'string' || !/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?\/?$/i.test(valgt)) return { feil: 'ugyldig-svar' }
  try {
    return { adresse: new URL(valgt).origin }
  } catch {
    return { feil: 'ugyldig-svar' }
  }
}

/** Skjold OS-adressen en lagret tjenesteadresse hører til. Bare for tilganger som ble lagret før Huske husket Skjold OS-adressen. */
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
  /** Serverens kjennemerke. Slik kjennes Skjold OS igjen. */
  kjennemerke: '/api/trust',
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
 * PLASSHOLDER: profilbilde. Godtas fra Huske-serveren brukeren er logget inn på, og fra Skjold Cloud på domenet brukeren skrev.
 * Bilder på egen server gis som sti, så tilgangen aldri følger med til en annen adresse.
 */
export function bildeAdresse(verdi: unknown, tjeneste?: string, domene?: string | null) {
  if (typeof verdi !== 'string') return
  const egen = tjeneste && verdi.startsWith(tjeneste + '/') ? verdi.slice(tjeneste.length) : verdi
  if (/^\/api\/me\/avatar\?v=[a-f0-9]{1,32}$/.test(egen)) return egen
  const sky = domene ? skjoldCloud(domene) : ''
  if (sky && verdi.startsWith(sky + '/') && /^\/oauth\/bilde\/[a-zA-Z0-9_%~-]+(?:\?v=[a-f0-9]{1,64})?$/.test(verdi.slice(sky.length))) return verdi
}
