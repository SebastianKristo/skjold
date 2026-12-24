export const VARIGHET = 1350;
export const UT = 1053;

export function fase(t: number, start: number, slutt: number) {
  'worklet';
  return Math.max(0, Math.min(1, (t - start) / (slutt - start)));
}

export function myk(x: number) {
  'worklet';
  return x * x * (3 - 2 * x);
}

export function skala(t: number) {
  'worklet';
  if (t < 310) return 1.045 - 0.395 * (1 - t / 310) ** 3;
  if (t < 486) return 1.045 - 0.045 * myk(fase(t, 310, 486));
  return 1 + 0.08 * myk(fase(t, UT, VARIGHET));
}

export function blender(t: number, lag: number) {
  'worklet';
  const start = 135 + [3, 1, 0, 2, 4][lag] * 45;
  const x = fase(t, start, start + 360);
  // Som Studio (Skjold-OS/Studio/Oppstart.html): bladet toner inn på en tredel av tiden og svinger litt forbi.
  return { synlig: Math.min(1, x * 3), posisjon: 1 - (1 - x) ** 2 * (1 - 2.2 * x) };
}
