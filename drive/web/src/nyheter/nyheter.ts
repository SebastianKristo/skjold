// «Hva er nytt»: hvilke nyheter brukeren har sett, lagret lokalt per id (localStorage).
// Felles for web-klientene: Drive-web, Drive for Mac og Windows (drive/desktop) og Kontor for Mac og Windows
// (kontor/desktop). Skjold Skriv har en kopi (skriv/apps/web/src/nyheter/nyheter.ts). Endrer du én, endre begge.
// Forbildet er Skjold Notat (notat/src/nyheter.mjs). Expo-appene har den samme logikken i drive/app/src/core/nyheter.ts.
//
// Regelen for «ny installasjon»: var brukeren allerede logget inn da appen startet, er det en oppdatering, og nyheter
// som ikke er sett, vises. Måtte brukeren logge inn (ny installasjon, ny nettleser eller ny innlogging), regnes alt som
// sett, så arket ikke kommer rett etter innloggingen. Etter det huskes hver id for seg.

export type Plattform = 'web' | 'desktop' | 'ios' | 'android' | 'mac';

export interface Nyhet {
  /** Unik og fast. Den lagres som sett på enheten, så den må aldri endres. */
  id: string;
  /** Versjonen nyheten kom i (valgfri, vises i toppen av arket). */
  versjon?: string;
  tittel: string;
  tekst: string;
  /** Navnet på en tegning i tegninger-fila til appen. */
  illustrasjon?: string;
  /** Hvor nyheten vises. Tom eller utelatt: overalt. */
  plattformer?: Plattform[];
}

export interface Nyhetslager {
  /** Kalles én gang når appen vet om brukeren var logget inn ved start. */
  start(varInnlogget: boolean): void;
  /** Nyhetene for plattformen som ikke er sett, i rekkefølgen i lista (nyest først). */
  usette(plattform: Plattform): Nyhet[];
  /** Alle nyhetene for plattformen, også de som er sett (til «Hva er nytt» i innstillingene). */
  alle(plattform: Plattform): Nyhet[];
  merkSett(ids: string[]): void;
}

export const forPlattform = (liste: Nyhet[], p: Plattform) => liste.filter((n) => !n.plattformer?.length || n.plattformer.includes(p));

/** Lager for én app. `nøkkel` er nøkkelen i localStorage, f.eks. «skjold-drive:nyheter-sett». */
export function lagNyhetslager(nøkkel: string, liste: Nyhet[]): Nyhetslager {
  const les = (): string[] | null => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(nøkkel) ?? 'null');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
    } catch {
      return null;
    }
  };
  const skriv = (ids: string[]) => {
    try {
      localStorage.setItem(nøkkel, JSON.stringify(ids));
    } catch {
      /* privat modus: arket kan komme igjen neste gang */
    }
  };
  let klar = false;
  return {
    start(varInnlogget) {
      if (klar) return;
      klar = true;
      if (les()) return;
      skriv(varInnlogget ? [] : liste.map((n) => n.id));
    },
    usette(p) {
      // Uten lagret liste (start ikke kalt ennå, eller ingen lagring): ingenting er usett, så arket ikke maser.
      const sett = new Set(les() ?? liste.map((n) => n.id));
      return forPlattform(liste, p).filter((n) => !sett.has(n.id));
    },
    alle: (p) => forPlattform(liste, p),
    merkSett(ids) {
      const sett = new Set(les() ?? []);
      ids.forEach((id) => sett.add(id));
      skriv([...sett]);
    },
  };
}
