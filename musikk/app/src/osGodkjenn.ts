// Skjold OS viser et tall eller et ord på nettsiden, og personen svarer her i appen.
// Enten prøver noen å logge inn på kontoen (OS-026), eller så er det prøven under Min konto (OS-020), som ikke logger noen inn. Ren logikk uten React Native, så den kan testes i Node (test/osGodkjenn.test.ts).
// Nettverket ligger i src/innlogging, skjermen i src/components/OsGodkjenning.tsx.

export type OsSporsmal = {
  id: string;
  slag: 'number' | 'approve' | 'word';
  /** Tre tall når slaget er «number», ellers tom. */
  valg: string[];
  /** Hvor forespørselen kommer fra, slik Skjold OS oppgir det. Kan være tom. */
  sted: string;
  /** Når den går ut på denne enhetens klokke. Regnes fra sekundene som er igjen, så feil klokke på telefonen ikke betyr noe. */
  til: number;
  /** Noen prøver å logge inn. Usant for prøven, og for en eldre Skjold OS som ikke sier det. */
  login: boolean;
};
export type OsUtfall = 'approved' | 'denied' | 'wrong' | 'expired';

/** Spørsmålet fra Skjold OS, eller null når ingen venter eller svaret ikke er gyldig. */
export function lesSporsmal(svar: unknown, naa = Date.now()): OsSporsmal | null {
  const q = (svar as { question?: Record<string, unknown> | null } | null)?.question;
  if (!q || typeof q !== 'object') return null;
  const { id, kind, choices, place, seconds, login } = q;
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) return null;
  if (kind !== 'number' && kind !== 'approve' && kind !== 'word') return null;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  let valg: string[] = [];
  if (kind === 'number') {
    if (!Array.isArray(choices) || choices.length !== 3 || new Set(choices).size !== 3) return null;
    if (!choices.every((c) => typeof c === 'string' && /^\d{2}$/.test(c))) return null;
    valg = choices as string[];
  }
  return { id, slag: kind, valg, sted: typeof place === 'string' ? place.trim().slice(0, 80) : '', til: naa + Math.min(seconds, 600) * 1000, login: login === true };
}

/** En innlogging vises alltid. Prøven bare når brukeren har slått den på. */
export const skalVises = (q: OsSporsmal | null, provePaa: boolean): q is OsSporsmal => q !== null && (q.login || provePaa);

/** Et ukjent svar regnes aldri som godkjent. */
export function lesUtfall(svar: unknown): OsUtfall {
  const s = (svar as { state?: unknown } | null)?.state;
  return s === 'approved' || s === 'denied' || s === 'wrong' ? s : 'expired';
}

export const sekunderIgjen = (q: OsSporsmal, naa = Date.now()) => Math.max(0, Math.ceil((q.til - naa) / 1000));
export const tidTekst = (sek: number) => `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')}`;

/** Ventetid til neste spørring: 5 sekunder, og lengre når Skjold OS ikke svarer. */
export const ventetid = (feilPaaRad: number) => Math.min(60_000, 5000 * 2 ** Math.min(feilPaaRad, 4));
