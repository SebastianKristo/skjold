// Bare det første draget fra spillerens topp skal møte motstand.
export const TERSKEL = 150;
export function motstand(y: number) {
  'worklet';
  const drag = Math.max(0, Math.min(TERSKEL, y));
  // Gradvis tyngre. Ved 150 punkter har panelet bare flyttet seg 27.
  return drag * (0.72 + 0.10 * drag / TERSKEL);
}

export function volumtikk(forrige: number, neste: number, tidSiden: number) {
  return Math.abs(neste - forrige) >= 3 && tidSiden >= 55;
}
