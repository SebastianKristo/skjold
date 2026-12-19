// Sidepanelet på nettbrett: hvilke snarveier som står under «Festede», og hvilke seksjoner som er lagt sammen.
// Ren logikk uten import, så den kan testes med `npm test`.

export interface Sidepanelvalg {
  /** Panelet er skjult (knappen øverst). Da står fanekapselen midt i toppfeltet i stedet. */
  skjult: boolean;
  /** Seksjoner som er lagt sammen («festede», «album» …). */
  lukket: string[];
  /** Snarveiene under «Festede», i rekkefølge. */
  festede: string[];
}

/** Snarveiene som står under «Festede» første gang. */
export const STANDARD_FESTEDE = ['favoritter', 'lagt-til', 'kart', 'videoer', 'skjermbilder', 'selfie', 'panorama', 'dokumenter', 'redigert'];

export const STANDARD_SIDEPANEL: Sidepanelvalg = { skjult: false, lukket: ['album', 'delt', 'medier', 'mer'], festede: STANDARD_FESTEDE };

/** Slå en verdi av eller på i en liste (ny liste, samme rekkefølge; nye legges sist). */
export function veksle(liste: readonly string[], id: string): string[] {
  return liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
}

/** Rydd lagrede valg: ukjente snarveier tas bort, og mangler noe, brukes standarden. */
export function lesSidepanel(v: unknown, kjente: readonly string[]): Sidepanelvalg {
  if (!v || typeof v !== 'object') return { ...STANDARD_SIDEPANEL };
  const o = v as Partial<Sidepanelvalg>;
  const liste = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : null);
  const festede = liste(o.festede)?.filter((id) => kjente.includes(id));
  return {
    skjult: o.skjult === true,
    lukket: liste(o.lukket) ?? STANDARD_SIDEPANEL.lukket,
    festede: festede ?? STANDARD_FESTEDE.filter((id) => kjente.includes(id)),
  };
}

/** Reserver plass til begge fanene og verktøyene også i delt visning. */
export function ipadTopp(bredde: number, panel: boolean) {
  const toRader = !panel && bredde < 950;
  return { toRader, hoyde: toRader ? 132 : 80 };
}
