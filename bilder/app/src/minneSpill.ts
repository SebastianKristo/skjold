export type Posisjon = { minne: number; bilde: number };
export function bla(lengder: number[], p: Posisjon, steg: 1 | -1, heltMinne = false): Posisjon | null {
  const bilde = p.bilde + steg;
  if (!heltMinne && bilde >= 0 && bilde < lengder[p.minne]) return { ...p, bilde };
  const minne = p.minne + steg;
  if (minne < 0) return { minne: 0, bilde: 0 };
  if (minne >= lengder.length) return null;
  return { minne, bilde: heltMinne || steg > 0 ? 0 : lengder[minne] - 1 };
}

export function minneDrag(dy: number, vy: number, hoyde: number) {
  if (Math.abs(dy) < Math.min(110, hoyde * 0.16) && !(Math.abs(dy) > 18 && dy * vy > 12)) return 0;
  return dy < 0 ? 1 : -1;
}
