// Sidepanelet på iPad: om det er skjult, og hvilke seksjoner som er lagt sammen.
// Ren logikk uten import, så den kan testes med `npm test`.

export interface Sidepanelvalg {
  /** Panelet er skjult (knappen øverst). Da står fanekapselen midt i toppfeltet i stedet. */
  skjult: boolean;
  /** Seksjoner som er lagt sammen («plasseringer», «festet», «prosjekter» …). */
  lukket: string[];
}

export const STANDARD_SIDEPANEL: Sidepanelvalg = { skjult: false, lukket: ['mer'] };

/** Slå en verdi av eller på i en liste (ny liste, samme rekkefølge; nye legges sist). */
export function veksle(liste: readonly string[], id: string): string[] {
  return liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
}

/** Rydd lagrede valg: mangler noe, brukes standarden. */
export function lesSidepanel(v: unknown): Sidepanelvalg {
  if (!v || typeof v !== 'object') return { ...STANDARD_SIDEPANEL };
  const o = v as Partial<Sidepanelvalg>;
  const lukket = Array.isArray(o.lukket) ? o.lukket.filter((y): y is string => typeof y === 'string') : null;
  return { skjult: o.skjult === true, lukket: lukket ?? STANDARD_SIDEPANEL.lukket };
}
