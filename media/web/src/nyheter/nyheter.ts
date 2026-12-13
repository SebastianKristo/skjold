// «Hva er nytt i Skjold Media»: nyhetene som vises i et ark etter en oppdatering (docs/nyheter.md).
//
// Slik legger du til en nyhet:
// 1. Legg den øverst i NYHETER. `id` må være unik og aldri endres (den lagres som sett i nettleseren).
// 2. Bruk samme id i Apple-appen (apps/apple/Shared/App/Nyheter.swift) og Android-appen
//    (apps/android/app/src/main/java/no/skjold/app/ui/Nyheter.kt) hvis nyheten gjelder der også.
// 3. `tegning` er navnet på en tegning i Tegning.tsx (lag en ny der, eller bruk en som finnes).
// 4. `plattformer`: hvor nyheten vises. Tom liste = overalt. Web bruker 'web'.
// Bare skriv om ting som finnes i appen. Korte setninger.

export type Plattform = 'web' | 'iphone' | 'ipad' | 'mac' | 'appletv' | 'android' | 'androidtv';

export interface Nyhet {
  id: string;
  tittel: string;
  tekst: string;
  tegning: string;
  plattformer: Plattform[];
}

export const NYHETER: Nyhet[] = [
  {
    id: 'fanelinje-krymper',
    tittel: 'Fanelinjen gir plass',
    tekst: 'Når du ruller nedover, krymper fanelinjen til én glassknapp. Rull opp igjen, så er den tilbake.',
    tegning: 'fanelinje',
    plattformer: ['iphone'],
  },
  {
    id: 'mac-tastatur',
    tittel: 'Raskere med tastaturet',
    tekst: 'I spilleren hopper ← 10 sekunder tilbake og → 30 sekunder frem. Hold inne ⇧ for et helt minutt. Trykk ⌘K for å søke.',
    tegning: 'tastatur',
    plattformer: ['mac'],
  },
  {
    id: 'ipad-peker',
    tittel: 'Pek med mus eller Apple Pencil',
    tekst: 'Hold musepekeren eller Apple Pencil over et kort, så løfter det seg litt. Over tidslinjen i spilleren ser du et lite bilde fra filmen.',
    tegning: 'peker',
    plattformer: ['ipad'],
  },
  {
    id: 'android-store-skjermer',
    tittel: 'Bedre på store skjermer',
    tekst: 'På nettbrett og sammenleggbare telefoner er spilleren ikke lenger låst til liggende. Står telefonen halvveis åpen, legger videoen seg over bretten.',
    tegning: 'brett',
    plattformer: ['android'],
  },
  {
    id: 'logg-inn-med-skjold',
    tittel: 'Logg inn med Skjold',
    tekst: 'Innloggingen har fått knappen «Logg inn med Skjold». Har serveren slått det på, bruker du Skjold-kontoen din i stedet for et eget passord.',
    tegning: 'innlogging',
    plattformer: ['web', 'iphone', 'ipad', 'mac', 'android'],
  },
  {
    id: 'oppsettveiviser',
    tittel: 'Oppsettveiviser for serveren',
    tekst: 'Er du administrator, går veiviseren gjennom serveren steg for steg: avspilling, biblioteker, metadata og tilgang. Du kan kjøre den igjen fra innstillingene for serveren.',
    tegning: 'veiviser',
    plattformer: ['web', 'iphone', 'ipad', 'mac', 'android'],
  },
  {
    id: 'mykere-bevegelser',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper og kort gir litt etter når du trykker. Ark og menyer glir mykt inn og ut. Har du slått på «Reduser bevegelse», blir det bare en rolig toning.',
    tegning: 'bevegelse',
    plattformer: [],
  },
];

const PLATTFORM: Plattform = 'web';
const NOKKEL = 'skjold.nyheterSett';

const les = (): string[] | null => {
  try {
    const v = JSON.parse(localStorage.getItem(NOKKEL) ?? 'null');
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
const skriv = (ids: string[]) => {
  try {
    localStorage.setItem(NOKKEL, JSON.stringify(ids));
  } catch {
    /* privat modus */
  }
};

const gjelder = (n: Nyhet) => !n.plattformer.length || n.plattformer.includes(PLATTFORM);

/** Alle nyhetene for web, også de som er sett («Hva er nytt» i kontomenyen). */
export const alleNyheter = (): Nyhet[] => NYHETER.filter(gjelder);

/**
 * Kalles én gang ved oppstart (main.tsx), før appen lagrer noe. Fantes ingen Skjold-data i nettleseren fra før,
 * er det en ny installasjon: alt regnes som sett, så arket ikke vises.
 */
export function startNyheter(): void {
  if (les()) return;
  let fantes = false;
  try {
    for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)?.startsWith('skjold.')) fantes = true;
  } catch {
    /* ingen lagring */
  }
  skriv(fantes ? [] : NYHETER.map((n) => n.id));
}

/** Nyhetene brukeren ikke har sett ennå (ingen lagring = ingen nyheter). */
export function usette(): Nyhet[] {
  const sett = les();
  if (!sett) return [];
  return alleNyheter().filter((n) => !sett.includes(n.id));
}

export function merkSett(ids: string[]): void {
  const sett = new Set(les() ?? []);
  ids.forEach((id) => sett.add(id));
  skriv([...sett]);
}
