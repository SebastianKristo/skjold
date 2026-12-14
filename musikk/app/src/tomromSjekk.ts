// Ren logikk for trykk på tom plass i spillerlinja (brukes av src/tomrom.ts), uten React Native, så den kan
// testes i Node (test/tomrom.test.ts).

/** Elementer som har sin egen handling. Alt som kan få fokus med Tab (tabindex) er også med. */
export const EGEN_HANDLING =
  'button, a, input, select, textarea, label, [role="button"], [role="link"], [role="slider"], [role="menu"], [role="menuitem"], [role="tab"], [role="switch"], [role="checkbox"], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Lenger enn dette (i piksler) mellom trykk og slipp er et drag, ikke et klikk. */
export const DRAG = 6;

type Dom = { closest?: (sel: string) => unknown };

/** Startet trykket på tom plass i linja (`linje`), ikke i en knapp, glider eller lenke inne i den? */
export function erTomPlass(mål: unknown, linje: unknown): boolean {
  const el = mål as Dom | null;
  if (!el || typeof el.closest !== 'function') return false;
  const treff = el.closest(EGEN_HANDLING);
  return !treff || treff === linje;
}
