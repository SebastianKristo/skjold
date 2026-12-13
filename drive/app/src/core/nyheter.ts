// «Hva er nytt»: hvilke nyheter brukeren har sett, lagret lokalt per id. Ren TypeScript uten React Native, så den deles
// med Skjold Kontor-appen (kontor/app, se metro.config.js der) og kan testes (tests/nyheter.test.ts).
// Samme regler som web-klientene (drive/web/src/nyheter/nyheter.ts) og forbildet i Skjold Notat (notat/src/nyheter.mjs):
// - Var brukeren logget inn da appen startet, er det en oppdatering: nyheter som ikke er sett, vises én gang.
// - Måtte brukeren logge inn (ny installasjon eller ny innlogging), regnes alt som sett, så arket ikke kommer rett
//   etter innloggingen. Etter det huskes hver id for seg.

export type Plattform = 'web' | 'desktop' | 'ios' | 'android' | 'mac';

export interface Nyhet {
  /** Unik og fast. Den lagres som sett på enheten, så den må aldri endres. */
  id: string;
  /** Versjonen nyheten kom i (valgfri, vises i toppen av arket). */
  versjon?: string;
  tittel: string;
  tekst: string;
  /** Navnet på en tegning i nyhetstegninger.ts. */
  illustrasjon?: string;
  /** Hvor nyheten vises. Tom eller utelatt: overalt. */
  plattformer?: Plattform[];
}

/** Der lista over sette id-er lagres (en JSON-fil i appen, localStorage på web). */
export interface Lagring {
  les(): Promise<unknown>;
  skriv(ids: string[]): Promise<void>;
}

export interface Nyhetslager {
  /** Kalles én gang når appen vet om brukeren var logget inn ved start. */
  start(varInnlogget: boolean): Promise<void>;
  /** Sant når start er ferdig. */
  readonly klar: boolean;
  /** Nyhetene for plattformen som ikke er sett (tom før start er ferdig). */
  usette(p: Plattform): Nyhet[];
  /** Alle nyhetene for plattformen, også de som er sett («Hva er nytt» i innstillingene). */
  alle(p: Plattform): Nyhet[];
  merkSett(ids: string[]): Promise<void>;
}

export const forPlattform = (liste: Nyhet[], p: Plattform) => liste.filter((n) => !n.plattformer?.length || n.plattformer.includes(p));

export function lagNyhetslager(lagring: Lagring, liste: Nyhet[]): Nyhetslager {
  let sett: Set<string> | null = null;
  let startet: Promise<void> | null = null;
  return {
    start(varInnlogget) {
      startet ??= (async () => {
        const v = await lagring.les().catch(() => null);
        if (Array.isArray(v)) {
          sett = new Set(v.filter((x): x is string => typeof x === 'string'));
          return;
        }
        const ids = varInnlogget ? [] : liste.map((n) => n.id);
        sett = new Set(ids);
        await lagring.skriv(ids).catch(() => undefined);
      })();
      return startet;
    },
    get klar() {
      return sett !== null;
    },
    usette(p) {
      const s = sett;
      return s ? forPlattform(liste, p).filter((n) => !s.has(n.id)) : [];
    },
    alle: (p) => forPlattform(liste, p),
    async merkSett(ids) {
      const s = sett ?? new Set<string>();
      ids.forEach((id) => s.add(id));
      sett = s;
      await lagring.skriv([...s]).catch(() => undefined);
    },
  };
}
