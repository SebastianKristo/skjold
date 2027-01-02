// Bruk bredden som er igjen etter sidefelt og marger, også i delt iPad-vindu.
export function naaLayout(bredde: number, antall: number) {
  const plass = Math.max(0, bredde - 32);
  const stablet = plass < 620;
  const kort = stablet ? plass : Math.min(456, Math.max(300, Math.round(plass * 0.32)));
  const rom = Math.floor((plass - kort) / 300);
  const kolonner = stablet ? 1 : Math.max(1, Math.min(5, rom, Math.ceil(antall / 3)));
  const rader = Math.min(stablet ? 2 : 3, Math.ceil(antall / kolonner));
  return { stablet, kort, kolonner, rader, høyde: stablet ? 144 : Math.max(152, rader * 64) };
}
