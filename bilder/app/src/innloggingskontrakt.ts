// Funksjonene i innloggingen etter den felles kontrakten (Skjold-OS/Studio/INNLOGGING.md).
// Ren logikk uten React Native, farger eller tekster til brukeren. Testet i test/innloggingskontrakt.test.ts.
// Endrer Skjold en funksjon, endres den her og i src/innloggingslag.ts. Skjermene røres ikke.

/** Kontraktversjonen appen følger. */
export const KONTRAKT = '0.4';

/** Tilstandene innloggingslaget gir (kontraktens punkt 7). */
export type Tilstand = 'ingen_server' | 'klar' | 'venter' | 'krever_kode' | 'innlogget' | 'utlogget';

/** Feilene innloggingslaget gir (kontraktens punkt 7). `feil_utsteder` (sertifikatlåsingen) og `annet` er appens egne tillegg. «Avbrutt» er ikke en feil. */
export type FeilType = 'avslatt' | 'utlopt' | 'feil_kode' | 'ingen_kontakt' | 'ingen_tilgang' | 'for_mange'
  | 'ugyldig_adresse' | 'ugyldig_svar' | 'lagring_feilet' | 'feil_utsteder' | 'annet';

export const FEILTYPER: readonly FeilType[] = ['avslatt', 'utlopt', 'feil_kode', 'ingen_kontakt', 'ingen_tilgang', 'for_mange',
  'ugyldig_adresse', 'ugyldig_svar', 'lagring_feilet', 'feil_utsteder', 'annet'];

/** Feilen skjermene får. `detalj` er serverens egen melding når den har en, og vises bare for `annet`. */
export class InnloggingFeil extends Error {
  type: FeilType;
  detalj?: string;
  constructor(type: FeilType, detalj?: string) {
    super(type);
    this.name = 'InnloggingFeil';
    this.type = type;
    this.detalj = detalj;
  }
}

export type FunksjonId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'V1' | 'V2' | 'V3';

import { HINT, RUTER } from './innloggingPlassholder.ts';

/** Hvor funksjonen gjennomføres i dag. */
export type Sted = 'i appen' | 'i nettleser/systemvindu' | 'mangler' | 'gjelder ikke';

export interface Funksjon {
  navn: string;
  sted: Sted;
  /** Metoden i innloggingslaget (src/innloggingslag.ts) som skjermene kaller. */
  kall: string;
  /** Ruten funksjonen kaller i dag. */
  rute: string;
}

const hint = (h: string) => (RUTER.finnTjeneste && h ? `GET <Skjold Cloud>${RUTER.finnTjeneste} med login_hint=${h}, GET /api/auth/skjold/config, POST /api/auth/skjold/app` : '');
const hos = (rute: string, f: Omit<Funksjon, 'rute'>): Funksjon => (rute ? { ...f, rute } : { navn: f.navn, sted: 'mangler', kall: '', rute: '' });

/**
 * Hva Skjold Bilder har av kontraktens funksjoner, og hvilken rute hver av dem kaller i dag.
 * Rutene og adressene hos Skjold kommer fra plassholderfila (src/innloggingPlassholder.ts). En tom plassholder
 * gir «mangler». F2–F4, F6 og F7 skjer i systemets nettleserark til servertråden har egne ruter.
 */
export const FUNKSJONER: Record<FunksjonId, Funksjon> = {
  F1: hos(RUTER.parStart && `POST <Skjold OS>${RUTER.parStart}, ${RUTER.godkjenning('<ref>')}, POST ${RUTER.parClaim}`, { navn: 'Logg inn med Skjold', sted: 'i appen', kall: 'par' }),
  F2: hos(hint(HINT.F2), { navn: 'Passnøkkel', sted: 'i nettleser/systemvindu', kall: 'medSkjold' }),
  F3: hos(hint(HINT.F3), { navn: 'QR-kode', sted: 'i nettleser/systemvindu', kall: 'medSkjold' }),
  F4: hos(hint(HINT.F4), { navn: 'Passord og tofaktor', sted: 'i nettleser/systemvindu', kall: 'medSkjold' }),
  F5: { navn: 'Finn eller bytt server', sted: 'i appen', kall: 'settDomene', rute: 'ingen (delt lager, skjold.installasjon.v1)' },
  F6: hos(RUTER.opprettKonto && `<Skjold Cloud>${RUTER.opprettKonto}`, { navn: 'Opprett konto', sted: 'i nettleser/systemvindu', kall: 'opprettKonto' }),
  F7: hos(hint(HINT.F7), { navn: 'Glemt passord', sted: 'i nettleser/systemvindu', kall: 'medSkjold' }),
  F8: { navn: 'Velkommen tilbake', sted: 'i appen', kall: 'erInnlogget', rute: 'ingen (lagret tilgang i sikkert lager, appen åpner rett)' },
  F9: { navn: 'Logg ut', sted: 'i appen', kall: 'loggUt', rute: (RUTER.session ? `DELETE <Skjold OS>${RUTER.session}, ` : '') + 'POST /api/auth/logout' },
  V1: { navn: 'Bruk lokal server', sted: 'i appen', kall: 'loggInnLokalt', rute: 'GET /api/health, GET /api/setup, POST /api/auth/login, POST /api/setup, POST /api/auth/glemt' },
  V2: { navn: 'Fortsett lokalt', sted: 'gjelder ikke', kall: '', rute: '' },
  V3: { navn: 'Demo', sted: 'i appen', kall: 'demo', rute: 'ingen (innebygde eksempeldata, bare iPhone og iPad)' },
};

/** Plattformene som har inngang til demo (kontraktens punkt 9). Web og Mac er ikke krav og står som før. */
export const harDemo = (os: string) => os === 'ios' || os === 'web';

/** Hva kallet gjaldt, for å skille feil kode fra feil passord og avslått paring fra utløpt. */
export type Kall = 'paring_start' | 'paring_claim' | 'innlogging' | 'kode' | 'annet';

/**
 * Feilen for et svar fra Skjold OS eller appens egen server. Status 0 betyr at serveren ikke svarte.
 * Paring (kontraktens punkt 8): 400 og 403 fra pair-start er «appen har ikke tilgang», 429 er «for mange forsøk».
 * 404 fra pair-claim er «avslått» (appen teller selv de 180 sekundene), 401 er «utløpt».
 */
export function feilFraStatus(status: number, kall: Kall): FeilType {
  if (status === 0 || status === 424 || (status >= 502 && status <= 504)) return 'ingen_kontakt';
  if (status === 429) return 'for_mange';
  if (status === 403) return 'ingen_tilgang';
  if (kall === 'paring_start') return status === 400 ? 'ingen_tilgang' : 'annet';
  if (kall === 'paring_claim') return status === 404 ? 'avslatt' : status === 401 || status === 410 ? 'utlopt' : 'annet';
  if (kall === 'kode') return status === 401 || status === 400 ? 'feil_kode' : 'annet';
  if (kall === 'innlogging') return status === 401 ? 'avslatt' : 'annet';
  // Andre kall: serverens egen melding sier mest.
  return 'annet';
}

/** Tilstanden skjermene skal vise. */
export function tilstand(o: { innlogget: boolean; venter: boolean; harServer: boolean; kreverKode?: boolean; loggetUt?: boolean }): Tilstand {
  if (o.innlogget) return 'innlogget';
  if (o.kreverKode) return 'krever_kode';
  if (o.venter) return 'venter';
  if (o.loggetUt) return 'utlogget';
  return o.harServer ? 'klar' : 'ingen_server';
}

/** Svaret fra POST /api/pair-start: sekssifret kode, bevis og referanse. Alt annet avvises. */
export function gyldigParing(o: { code?: unknown; proof?: unknown; ref?: unknown } | null): o is { code: string; proof: string; ref: string } {
  return !!o && typeof o.code === 'string' && /^[0-9]{6}$/.test(o.code)
    && typeof o.proof === 'string' && /^[a-f0-9]{64}$/.test(o.proof)
    && typeof o.ref === 'string' && /^[a-f0-9]{32}$/.test(o.ref);
}

/** Tilgangen fra paringen har denne formen. */
export const erParingstilgang = (token: unknown): token is string => typeof token === 'string' && /^skm_[a-f0-9]{64}$/.test(token);

/** Tilgangen fra POST /api/pair-claim: bare for denne appen, og bare i riktig form. */
export function gyldigTilgang(o: { app?: unknown; token?: unknown } | null, app: string): o is { app: string; token: string } {
  return !!o && o.app === app && erParingstilgang(o.token);
}

/** Paringen utløper etter 180 sekunder. Serveren sletter utløpte paringer, så appen teller selv. */
export const PARING_MS = 180000;
