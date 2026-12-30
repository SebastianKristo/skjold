// Behold litt av forrige del synlig, slik at det er lett å kjenne seg igjen.
export function filterkant(bredde: number, innhold: number, x: number): number | null {
  const slutt = innhold - bredde;
  if (bredde <= 0 || slutt <= 1 || x >= slutt - 1) return null;
  return Math.min(slutt, Math.max(0, x) + Math.max(1, bredde - 88));
}
