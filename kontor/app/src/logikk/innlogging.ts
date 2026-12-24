// Innloggingen som funksjoner, etter kontrakten Skjold-OS/Studio/INNLOGGING.md. Ren TypeScript uten React Native:
// hvilke funksjoner appen har, hvor de skjer og hvilken rute de kaller, og hvordan svar blir til tilstander og feil.
// Her står ingen farger, tekster til brukeren eller oppsett. Skjermene (src/studio/) viser tilstandene slik de vil.
// Endres en funksjon hos Skjold, endres den her og i src/innlogging/lag.ts, ikke i skjermene.

import { DOMENE_NØKKEL, RUTER, SKJOLD_METODE } from '../innlogging/plassholder';

/** Kontraktversjonen appen følger. */
export const KONTRAKT = '0.4';

export type FunksjonId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'V1' | 'V2' | 'V3';

/** Hvor funksjonen gjennomføres i dag. */
export type Sted = 'appen' | 'nettleser' | 'mangler' | 'gjelder-ikke';

export interface Funksjon {
  /** Hvor brukeren gjør det. */
  sted: Sted;
  /** Funksjonen i innloggingslaget (src/innlogging/lag.ts) skjermene kaller. Tom når appen ikke har funksjonen. */
  kall: string;
  /** Ruten(e) laget kaller i dag. */
  rute: string;
}

const finn = (id: 'F2' | 'F3' | 'F4' | 'F7'): Funksjon => RUTER[id]
  ? { sted: 'nettleser', kall: 'medSkjold', rute: `GET <cloud>${RUTER[id]}?login_hint=${SKJOLD_METODE[id]}` + (id === 'F7' ? '' : ' → POST <drive>/api/auth/skjold/app') }
  : { sted: 'mangler', kall: '', rute: '' };

/**
 * Funksjonene i kontrakten og hvor de ligger i denne appen. Rutene hos Skjold kommer fra plassholderfila
 * (src/innlogging/plassholder.ts); en tom rute der gir «mangler» her, og da skjuler skjermene valget.
 * «nettleser» betyr at Skjold tar imot passnøkkel, passord og kode i systemets nettleserark.
 */
export const FUNKSJONER: Record<FunksjonId, Funksjon> = {
  F1: { sted: 'appen', kall: 'startGodkjenning', rute: `POST <os>${RUTER.parStart}, POST <os>${RUTER.parClaim}; godkjenning på <os>${RUTER.godkjenning}; GET <tjeneste>${RUTER.meg}` },
  F2: finn('F2'),
  F3: finn('F3'),
  F4: finn('F4'),
  F5: { sted: 'appen', kall: 'settDomene', rute: `ingen (delt lager mellom Skjold-appene: ${DOMENE_NØKKEL})` },
  F6: RUTER.F6 ? { sted: 'nettleser', kall: 'opprettKonto', rute: `GET <cloud>${RUTER.F6}` } : { sted: 'mangler', kall: '', rute: '' },
  F7: finn('F7'),
  F8: { sted: 'appen', kall: 'harKonto', rute: 'ingen (lagret domene); deretter som F1' },
  F9: { sted: 'appen', kall: 'loggUt', rute: `POST <drive>/api/auth/logout` + (RUTER.F9 ? `; DELETE <os>${RUTER.F9} for tilgang fra paring` : '') },
  V1: { sted: 'appen', kall: 'loggInnLokalt', rute: 'GET <drive>/api/system/info, POST <drive>/api/auth/login' },
  V2: { sted: 'gjelder-ikke', kall: '', rute: '' },
  V3: { sted: 'appen', kall: 'startDemo', rute: 'ingen (lokale eksempeldata, ingen server)' },
};

/** Har appen funksjonen? Skjermene skjuler valg som mangler. */
export const har = (id: FunksjonId): boolean => FUNKSJONER[id].sted === 'appen' || FUNKSJONER[id].sted === 'nettleser';

export { SKJOLD_METODE };
export type SkjoldMetode = (typeof SKJOLD_METODE)[keyof typeof SKJOLD_METODE];

/** Tilstandene i kontraktens punkt 7. «krever-engangskode» kommer når passord og kode (F4) gjøres i appen. */
export type Tilstand = 'ingen-server' | 'klar' | 'venter' | 'krever-engangskode' | 'innlogget' | 'utlogget';

/** Feilene i kontraktens punkt 7. Hver har sin egen melding i skjermene. «Avbrutt» er ikke en feil. */
export const FEIL = ['avslått', 'utløpt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange-forsøk', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet'] as const;
export type FeilSlag = (typeof FEIL)[number];

/** En feil fra innloggingslaget. `detalj` er det serveren selv sa, når den sa noe. */
export class InnloggingFeil extends Error {
  constructor(readonly slag: FeilSlag, readonly detalj = '') { super(slag); }
}

/** Tilstanden ut fra det appen vet. */
export function tilstand(o: { innlogget: boolean; venter: boolean; domene: string; harVærtInnlogget: boolean; engangskode?: boolean }): Tilstand {
  if (o.innlogget) return 'innlogget';
  if (o.engangskode) return 'krever-engangskode';
  if (o.venter) return 'venter';
  if (o.domene) return 'klar';
  return o.harVærtInnlogget ? 'utlogget' : 'ingen-server';
}

/**
 * Feilen for et svar fra paringen (Skjold-OS/beta2/src/server.py). Status 0 betyr at kallet ikke kom fram.
 *   pair-start: 400 ukjent tjeneste, 403 ikke godtatt (Origin eller Cookie), 429 for mange ventende
 *   pair-claim: 404 ukjent eller brukt referanse, 401 godkjenneren er ikke lenger innlogget, 429
 */
export function feilFraParing(kall: 'start' | 'claim', status: number): FeilSlag {
  if (status === 429) return 'for-mange-forsøk';
  if (status === 400 || status === 403) return 'ingen-tilgang';
  if (kall === 'claim' && status === 404) return 'avslått';
  if (kall === 'claim' && status === 401) return 'utløpt';
  return 'ingen-kontakt';
}

/** Feilen for et svar fra appens egen server (Skjold Drive) ved innlogging. */
export function feilFraServer(status: number): FeilSlag {
  if (status === 401) return 'feil-kode';
  if (status === 403) return 'ingen-tilgang';
  if (status === 429) return 'for-mange-forsøk';
  if (status >= 400 && status < 500 && status !== 404 && status !== 408) return 'avslått';
  return 'ingen-kontakt';
}

/**
 * Skal tilgangen fra paringen trekkes tilbake hos Skjold ved utlogging? Bare en nøkkel fra paring (skm_…), og bare
 * når appens server ligger på den samme verten som Skjold-domenet nøkkelen kom fra. Nøkkelen sendes aldri andre steder.
 */
export function kanTrekkesTilbake(token: string, server: string, domene: string): boolean {
  if (!/^skm_[a-f0-9]{64}$/.test(token) || !domene || !server.startsWith('https://')) return false;
  const vert = (adresse: string) => adresse.replace(/^https:\/\//, '').replace(/[:/].*$/, '');
  return vert(server) === vert(domene);
}

// ── Skjold-domenet (kontraktens punkt 5) ──────────────────────────────────────────────────────────────────────────

/**
 * Domenet appen skal bruke, ut fra det som er lagret: det delte lageret først, deretter det appen selv husket fra
 * før. `gyldig` kontrollerer verdien (osVert), så en ødelagt verdi aldri brukes.
 */
export function velgDomene(o: { delt?: string | null; egen?: string | null }, gyldig: (v: string) => string | null): string {
  for (const v of [o.delt ?? '', o.egen ?? '']) {
    const vert = v ? gyldig(v) : null;
    if (vert) return vert;
  }
  return '';
}

/** Første skjerm etter velkomsten (kontraktens punkt 4). */
export function førsteSteg(o: { domene: string; konto: boolean }): 'server' | 'metoder' | 'gjenoppta' {
  return !o.domene ? 'server' : o.konto ? 'gjenoppta' : 'metoder';
}

/** Demoen har bare inngang på iPhone og iPad (kontraktens punkt 9). Web er ikke krav og står som før. */
export const harDemo = (plattform: string): boolean => plattform !== 'android';
