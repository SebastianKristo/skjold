/**
 * Sørger for at samme artist ikke kommer to ganger på rad, når det går an.
 * Rekkefølgen beholdes ellers: kommer samme artist igjen, hentes den neste sangen med en annen artist fram.
 * Brukes etter filtre som fjerner sanger fra en ferdig spredd liste (for eksempel taket på YouTube-sanger i radioen).
 */
export function spreArtister<T>(liste: readonly T[], nokkel: (x: T) => string): T[] {
  const ut = [...liste];
  for (let i = 1; i < ut.length; i++) {
    if (nokkel(ut[i]) !== nokkel(ut[i - 1])) continue;
    const j = ut.findIndex((x, k) => k > i && nokkel(x) !== nokkel(ut[i - 1]));
    if (j < 0) break;
    const [flytt] = ut.splice(j, 1);
    ut.splice(i, 0, flytt);
  }
  return ut;
}
