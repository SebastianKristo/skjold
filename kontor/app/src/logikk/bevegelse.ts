// Bevegelsen i Skjold Kontor: felles verdier for varighet, kurver, fjær og trykk (se docs/bevegelse.md).
// Ren logikk uten React Native, så den kan testes. Animasjonene selv ligger i src/bevegelse.tsx.

/** Varighet i millisekunder. Ut er ca. 70 % av inn. */
export const VARIGHET = {
  /** Trykk, hover og farge. */
  kort: 120,
  /** Menyer og popover inn, faner og sider i et ark. */
  middels: 220,
  /** Ark og sider. */
  lang: 340,
  /** Innhold som kommer når det er lastet. */
  toning: 150,
} as const;

/** Varigheten ut for en varighet inn (ca. 70 %). */
export const ut = (inn: number) => Math.round(inn * 0.7);

/** Kurvene som cubic-bezier-punkter: inn (decelerate) for det som kommer, ut (accelerate) for det som går. */
export const KURVE = {
  inn: [0.2, 0.8, 0.2, 1] as const,
  ut: [0.4, 0, 1, 1] as const,
};

/** Fjæren for ting som slippes eller følger fingeren: rask, uten synlig overskyting. */
export const FJÆR = { stiffness: 380, damping: 34, mass: 1 } as const;

/** Lister: hvor langt nye elementer glir opp, forsinkelsen mellom dem, og hvor mange som får forsinkelse. */
export const LISTE = { avstand: 7, forsinkelse: 25, maks: 8 } as const;

/** Forsinkelsen for element nr. `i` i en liste som toner inn (de første åtte, så samtidig). */
export const forsinkelse = (i: number) => Math.min(Math.max(i, 0), LISTE.maks) * LISTE.forsinkelse;

/** Hvor mye en trykkflate krymper: store kort og rader 0,985, ellers 0,97. Hele skjermer og bakgrunner: ingenting. */
export function trykkSkala(bredde: number, høyde: number): number {
  if (høyde >= 320) return 1;
  return bredde > 260 ? 0.985 : 0.97;
}

/** Motstand i enden (gummibånd): jo lenger du drar forbi, jo mindre følger flaten med. */
export function gummibånd(forbi: number, grense = 120): number {
  const a = Math.abs(forbi);
  const v = (a * grense) / (a + grense) * 0.55;
  return forbi < 0 ? -v : v;
}

/** Skal et ark lukkes når fingeren slippes? Langt nok ned, eller raskt nok nedover (punkter per ms). */
export function skalLukke(dy: number, fart: number, høyde = 0): boolean {
  const terskel = Math.max(80, Math.min(140, høyde * 0.25));
  return dy > terskel || (fart > 0.8 && dy > 12);
}
