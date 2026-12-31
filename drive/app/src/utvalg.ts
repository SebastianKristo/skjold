// Regler for flervalget. Ren logikk uten React Native, så den kan testes.

type MedId = { id: string };

/** Legg til eller fjern. `tomt` er sant når det siste elementet ble fjernet, og markeringen skal avsluttes. */
export function byttValg<T extends MedId>(valgte: T[], e: T): { valgte: T[]; tomt: boolean } {
  const fantes = valgte.some((x) => x.id === e.id);
  const neste = fantes ? valgte.filter((x) => x.id !== e.id) : [...valgte, e];
  return { valgte: neste, tomt: fantes && !neste.length };
}

/**
 * Etter en oppdatering: fjern det som ikke finnes lenger, og bruk de ferske opplysningene (navn, sti, stjerne).
 * Gir samme liste tilbake når ingenting er endret.
 */
export function friskValg<T extends MedId>(valgte: T[], liste: T[]): T[] {
  if (!valgte.length) return valgte;
  const ferske = new Map(liste.map((e) => [e.id, e]));
  const neste = valgte.flatMap((e) => ferske.get(e.id) ?? []);
  return neste.length === valgte.length && neste.every((e, i) => e === valgte[i]) ? valgte : neste;
}

/** Kjør én handling per element. Feil stopper ikke resten, men telles, så meldingen kan si hva som skjedde. */
export async function forHver<T>(liste: T[], gjør: (e: T) => Promise<unknown>): Promise<{ ok: number; feil: string | null }> {
  let ok = 0;
  let feil: string | null = null;
  for (const e of liste) {
    try { await gjør(e); ok += 1; } catch (x) { feil = (x as Error).message || 'Noe gikk galt.'; }
  }
  return { ok, feil };
}
