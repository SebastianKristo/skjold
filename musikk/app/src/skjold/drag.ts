// Bare det første draget fra spillerens topp skal møte motstand.
export const TERSKEL = 64;
export function motstand(y: number) {
  'worklet';
  return Math.max(0, Math.min(TERSKEL, y)) * 0.52;
}

export function volumtikk(forrige: number, neste: number, tidSiden: number) {
  return Math.abs(neste - forrige) >= 3 && tidSiden >= 55;
}
