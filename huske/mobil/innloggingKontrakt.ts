// Skjold Huske · innloggingslaget, den rene delen. Følger Skjold-OS/Studio/INNLOGGING.md, kontraktversjon 0.4.
// Her står hvilke funksjoner appen har, hvor de gjennomføres, og hvilke tilstander og feil laget gir.
// Filen har ingen farger, tekster til brukeren eller oppsett. Tekstene står i innloggingTekster.ts.

import { METODE, RUTER as R } from './innloggingPlassholder.ts'
import type { Vei } from './calendar.ts'

export const KONTRAKT = '0.4'
export const PARING_MS = 180000

export type Funksjon = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'V1' | 'V2' | 'V3'
export type Sted = 'app' | 'nettleser' | 'mangler' | 'gjelder-ikke'

/** En funksjon med tom plassholder står som «mangler». */
function rad(navn: string, sted: Sted, ruter: string[] = [], krav: string[] = ruter) {
  return { navn, sted: krav.every(Boolean) ? sted : ('mangler' as Sted), ruter: ruter.filter(Boolean) }
}

/** Hvor hver funksjon gjennomføres i dag, og hvilke ruter den kaller. Rutene står i innloggingPlassholder.ts. */
export const FUNKSJONER: Record<Funksjon, { navn: string; sted: Sted; ruter: string[] }> = {
  F1: rad('Logg inn med Skjold', 'nettleser', [R.finn, R.start, R.bytte, R.parStart, R.parHent]),
  F2: rad('Passnøkkel', 'nettleser', [R.start, R.bytte], [R.start, R.bytte, METODE.F2]),
  F3: rad('QR-kode', 'nettleser', [R.start, R.bytte], [R.start, R.bytte, METODE.F3]),
  F4: rad('Passord og tofaktor', 'nettleser', [R.start, R.bytte], [R.start, R.bytte, METODE.F4]),
  F5: rad('Finn eller bytt server', 'app'),
  F6: rad('Opprett konto', 'nettleser', [R.konto]),
  F7: rad('Glemt passord', 'nettleser', [R.start], [R.start, METODE.F7]),
  F8: rad('Velkommen tilbake', 'app', [R.start, R.bytte]),
  F9: rad('Logg ut', 'app', [R.okt, R.utEgen]),
  V1: rad('Bruk lokal server', 'app', [R.oppdag, R.start, R.bytte]),
  V2: rad('Fortsett lokalt', 'app'),
  V3: rad('Demo', 'gjelder-ikke'),
}

export type Tilstand = 'ingen-server' | 'klar' | 'venter' | 'krever-kode' | 'innlogget' | 'utlogget'
export type Feil =
  | 'avslatt' | 'utlopt' | 'feil-kode' | 'ingen-kontakt' | 'ingen-tilgang' | 'for-mange-forsok'
  | 'ugyldig-adresse' | 'ugyldig-svar' | 'lagring-feilet' | 'ingen-tjeneste' | 'serverfeil'
/** Det laget kan melde. «avbrutt» er brukerens eget valg og vises ikke som feil. */
export type Utfall = Feil | 'avbrutt' | 'ukjent'

/** V3: Huske 6 har ingen demo her. iPhone har sin egen app. */
export function harDemo(_plattform: string) {
  return false
}

/**
 * Statuskodene fra paringen (kontraktens punkt 8). null betyr at appen skal fortsette: 200 er ferdig, 202 venter.
 * Serveren sletter utløpte paringer, så appen teller tiden selv.
 */
export function paringsUtfall(steg: 'start' | 'claim', status: number, brukt = 0): Feil | null {
  if (status === 200 || (steg === 'claim' && status === 202)) return null
  if (status === 429) return 'for-mange-forsok'
  if (status >= 500) return 'serverfeil'
  if (steg === 'start') return status === 400 || status === 403 ? 'ingen-tilgang' : 'ugyldig-svar'
  if (status === 401 || brukt >= PARING_MS) return 'utlopt'
  return status === 404 ? 'avslatt' : 'ugyldig-svar'
}

/**
 * Hvem svarte på pair-start? Skjold OS gir ref, proof og code. 404, omdirigering, en nettside eller JSON uten feltene
 * betyr at domenet ikke er Skjold OS, og da brukes Skjold Cloud. Alt annet er en feil. Den skal vises, aldri sendes videre.
 */
export function hvemSvarte(status: number, omdirigert: boolean, data: unknown): 'cloud' | Feil | { ref: string; proof: string; code: string } {
  if (omdirigert || status === 0 || (status >= 300 && status < 400) || [404, 405, 410].includes(status)) return 'cloud'
  if (status !== 200) return status >= 200 && status < 300 ? 'cloud' : paringsUtfall('start', status) ?? 'ugyldig-svar'
  const { ref, proof, code } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (ref == null || proof == null || code == null) return 'cloud'
  if (!/^[a-f0-9]{32}$/.test(String(ref)) || !/^[a-f0-9]{64}$/.test(String(proof)) || !/^[0-9]{6}$/.test(String(code))) return 'ugyldig-svar'
  return { ref: String(ref), proof: String(proof), code: String(code) }
}

/** Kjennetegnet på Skjold OS: svaret på /api/trust er null, eller serverens kjennemerke. */
export function erKjennemerke(data: unknown): boolean {
  if (data === null) return true
  const { pin, short, issuer } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  return typeof pin === 'string' && /^sha256:[a-f0-9]{64}$/.test(pin) && typeof short === 'string' && typeof issuer === 'string'
}

/** Veien en lagret innlogging kom fra. Innlogginger fra før Huske lagret veien, kjennes igjen på tilgangen. */
export function veiFor(c: { vei?: unknown; token?: unknown; os?: unknown }): Vei {
  if (c.vei === 'os' || c.vei === 'cloud' || c.vei === 'egen') return c.vei
  return c.os || /^skm_/.test(String(c.token)) ? 'os' : 'cloud'
}

/** Tilstanden skjermene skal vise. */
export function tilstand(s: { harServer: boolean; tilkoblet: boolean; venter: boolean; nettoppLoggetUt?: boolean; krevKode?: boolean }): Tilstand {
  if (s.tilkoblet) return 'innlogget'
  if (s.krevKode) return 'krever-kode'
  if (s.venter) return 'venter'
  if (s.nettoppLoggetUt) return 'utlogget'
  return s.harServer ? 'klar' : 'ingen-server'
}

/**
 * Gjør en feil fra account.ts, cloud.ts, Pair.ts eller nettverket om til en av kontraktens feil.
 * Koden for engangskode og antall forsøk kontrolleres i dag i nettleseren hos Skjold OS,
 * så «feil-kode» og «for-mange-forsok» kommer bare hvis serveren svarer med 401 eller 429.
 */
export function utfall(feil: unknown): Utfall {
  const navn = feil instanceof Error ? feil.name : ''
  const tekst = feil instanceof Error ? feil.message : String(feil ?? '')
  if (navn === 'AbortError' || tekst === 'Avbrutt') return 'avbrutt'
  if (tekst === '429' || /for mange/i.test(tekst)) return 'for-mange-forsok'
  if (/feil kode/i.test(tekst)) return 'feil-kode'
  if (tekst === 'Tiden er ute' || /utløpt/i.test(tekst)) return 'utlopt'
  if (navn === 'TypeError' || /network request failed|fikk ikke kontakt|failed to fetch/i.test(tekst)) return 'ingen-kontakt'
  if (tekst === 'Mangler domene' || /gyldig https-adresse|bruk en https-adresse|bruk bare serveradressen/i.test(tekst)) return 'ugyldig-adresse'
  if (tekst === 'Ugyldig svar' || /kunne ikke fullføre innloggingen/i.test(tekst)) return 'ugyldig-svar'
  if (/^5\d\d$/.test(tekst)) return 'serverfeil'
  if (/kunne ikke lagre/i.test(tekst)) return 'lagring-feilet'
  if (tekst === 'Ugyldig tilgang' || tekst === 'Kan ikke hente konto' || tekst === 'Mangler tilgang' ||
      /tilhører ikke|koble huske-serveren til skjold|mangler konto-id/i.test(tekst)) return 'ingen-tilgang'
  if (tekst === 'Avvist' || tekst === '401' || tekst === '403' || /kunne ikke godkjenne/i.test(tekst)) return 'avslatt'
  return 'ukjent'
}
