/**
 * Feltene du har endret, og bare dem. Innstillingene sender aldri tilbake en verdi du ikke har skrevet inn selv
 * (før sendte «Lagre og finn enheter» hele skjemaet, også en adresse serveren hadde vist i feltet).
 */
export function bareEndret<K extends string>(nye: Record<K, string>, gamle: object | null | undefined): Partial<Record<K, string>> {
  const g = (gamle ?? {}) as Record<string, unknown>;
  const ut: Partial<Record<K, string>> = {};
  for (const k of Object.keys(nye) as K[]) {
    const før = typeof g[k] === 'string' ? (g[k] as string) : '';
    if (nye[k].trim() !== før.trim()) ut[k] = nye[k];
  }
  return ut;
}
