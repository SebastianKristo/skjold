// Innloggingskontrakten for Skjold-appene (Skjold-OS/Studio/INNLOGGING.md). Ren logikk uten nettverk,
// farger, tekster og oppsett. Testene i test/innlogging.test.ts låser funksjonene uavhengig av utseendet.
import { PLASSHOLDER } from './plassholder.ts';

/** Kontraktversjonen appen følger. */
export const KONTRAKT = '0.4';

/** Tilstandene innloggingslaget kan gi (kontraktens punkt 7). */
export const TILSTANDER = ['ingen-server', 'klar', 'venter', 'krever-kode', 'innlogget', 'utlogget'] as const;
export type Tilstand = (typeof TILSTANDER)[number];

/** Feilene innloggingslaget kan gi (kontraktens punkt 7). */
export const FEIL = ['avslatt', 'utlopt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet'] as const;
/** `annet` er feil utenfor kontrakten, for eksempel et oppsett som mangler på serveren. Da følger serverens forklaring med. */
export type Feilkode = (typeof FEIL)[number] | 'annet';

/** Brukeren lukket vinduet eller avbrøt. Det er ikke en feil: skjermen går stille tilbake til «klar». */
export class Avbrutt extends Error {
  constructor() {
    super('avbrutt');
    this.name = 'Avbrutt';
  }
}

export class InnloggingFeil extends Error {
  kode: Feilkode;
  /** Forklaring fra serveren. Vises bare for `annet`. */
  detalj: string;
  constructor(kode: Feilkode, detalj = '') {
    super(kode);
    this.name = 'InnloggingFeil';
    this.kode = kode;
    this.detalj = detalj;
  }
}

/** Hvor en funksjon gjennomføres i dag. */
export type Sted = 'appen' | 'systemvindu' | 'mangler' | 'gjelder-ikke';
export type Funksjon = {
  navn: string;
  /** Mot Skjold-domenet. */
  skjold: Sted;
  /** Mot Musikk-serveren (V1). */
  server: Sted;
  /** Rutene funksjonen kaller i dag. */
  ruter: readonly string[];
};

/**
 * Funksjonene i kontrakten og hvor Musikk har dem. Endres en funksjon i Skjold, endres raden her og funksjonen
 * med samme ID i index.ts. Skjermene røres ikke.
 */
const R = PLASSHOLDER.ruter;
/** Rutene mot Skjold kommer fra plassholderfila. Tom rute betyr at funksjonen mangler hos Skjold. */
const hos = (rute: string): Sted => (rute ? 'systemvindu' : 'mangler');
export const FUNKSJONER = {
  F1: { navn: 'Logg inn med Skjold', skjold: 'systemvindu', server: 'systemvindu',
    ruter: ['POST ' + R.parStart, R.godkjenn('<ref>'), 'POST ' + R.parHent, 'GET ' + R.meg, 'GET /api/auth/public/skjold'] },
  F2: { navn: 'Passnøkkel', skjold: hos(R.F2), server: 'appen',
    ruter: ['POST /api/auth/public/passkey/options', 'POST /api/auth/public/passkey/login'] },
  F3: { navn: 'QR-kode', skjold: hos(R.F3), server: 'appen', ruter: ['POST /api/auth/public/qr', 'GET /api/auth/public/qr/<id>'] },
  F4: { navn: 'Passord og tofaktor', skjold: hos(R.F4), server: 'appen', ruter: ['POST /api/auth/login'] },
  F5: { navn: 'Finn eller bytt server', skjold: 'appen', server: 'appen', ruter: [] },
  F6: { navn: 'Opprett konto', skjold: hos(R.F6), server: 'gjelder-ikke', ruter: [R.F6] },
  F7: { navn: 'Glemt passord', skjold: hos(R.F7), server: 'gjelder-ikke', ruter: [] },
  F8: { navn: 'Velkommen tilbake', skjold: 'mangler', server: 'appen', ruter: [] },
  F9: { navn: 'Logg ut', skjold: 'appen', server: 'appen', ruter: ['DELETE ' + R.F9, 'POST /api/me/godkjenn'] },
  V1: { navn: 'Bruk lokal server', skjold: 'gjelder-ikke', server: 'appen', ruter: ['GET /api/health'] },
  V2: { navn: 'Fortsett lokalt', skjold: 'gjelder-ikke', server: 'appen', ruter: [] },
  V3: { navn: 'Demo', skjold: 'gjelder-ikke', server: 'appen', ruter: [] },
} as const satisfies Record<string, Funksjon>;
export type FunksjonId = keyof typeof FUNKSJONER;

/**
 * Skjold-domenet brukeren oppgir (F5): domenet til Skjold OS-installasjonen de hører til, slik de skrev det.
 * Bare vertsnavnet: `https://` og en skråstrek til slutt fjernes, ingenting settes foran. Null når det ikke er et domene.
 * Ingen adresse er innebygd i appen, og Musikk-serveren (V1) er en annen adresse.
 */
export function skjoldDomene(tekst: string): string | null {
  const vert = tekst.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '');
  return vert.length <= 248 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(vert) ? vert : null;
}

/** Hva et kall gjelder. Samme statuskode betyr ulike ting i paringen og i innloggingen på Musikk-serveren. */
export type Kall = 'paring-start' | 'paring-hent' | 'innlogging' | 'kode' | 'kontakt';

/** Feilen for et HTTP-svar. 0 betyr at serveren ikke svarte. Gir null når svaret ikke er en feil i kontrakten. */
export function feilkode(status: number, kall: Kall): Feilkode | null {
  if (status === 0 || status >= 500) return 'ingen-kontakt';
  if (status === 429) return 'for-mange';
  if (status === 403) return 'ingen-tilgang';
  if (status === 408 || status === 410) return 'utlopt';
  // Skjold OS: 404 før fristen er avslått, 401 er utløpt. 400 og 403 fra start betyr at appen ikke har tilgang.
  if (kall === 'paring-hent') return status === 401 ? 'utlopt' : status === 404 ? 'avslatt' : null;
  if (kall === 'paring-start') return status === 400 ? 'ingen-tilgang' : null;
  if (kall === 'kontakt') return status === 404 ? 'ingen-kontakt' : null;
  if (status === 401 || status === 400) return kall === 'kode' ? 'feil-kode' : 'avslatt';
  return null;
}

export type Paring = { code: string; proof: string; ref: string };

/** Svaret når paringen starter: sekssifret kode, bevis og referanse. Alt annet avvises. */
export function gyldigParing(svar: unknown): Paring | null {
  const s = svar as Partial<Paring> | null;
  return s && typeof s.code === 'string' && /^[0-9]{6}$/.test(s.code) && typeof s.proof === 'string' && /^[a-f0-9]{64}$/.test(s.proof)
    && typeof s.ref === 'string' && /^[a-f0-9]{32}$/.test(s.ref) ? { code: s.code, proof: s.proof, ref: s.ref } : null;
}

/** Tilgangen fra paringen. Den må gjelde denne appen og ha appens egen form. */
export function gyldigTilgang(svar: unknown, app: string, prefiks: string): string | null {
  const s = svar as { app?: unknown; token?: unknown } | null;
  return s && s.app === app && typeof s.token === 'string' && new RegExp('^' + prefiks + '_[a-f0-9]{64}$').test(s.token) ? s.token : null;
}

/** Koden fra paringen gjelder i 180 sekunder. */
export const KODE_GJELDER_MS = 180_000;

/** Tilstanden ut fra det appen vet. `venter` settes mens en godkjenning pågår. */
export function tilstand(vet: { server: boolean; innlogget: boolean; venter: boolean; loggetUt: boolean; kreverKode?: boolean }): Tilstand {
  if (vet.innlogget) return 'innlogget';
  if (vet.venter) return 'venter';
  if (vet.kreverKode) return 'krever-kode';
  if (!vet.server) return 'ingen-server';
  return vet.loggetUt ? 'utlogget' : 'klar';
}
