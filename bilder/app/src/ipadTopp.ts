/** Reserver plass til fanene og verktøyene også i delt visning. */
export function ipadTopp(bredde: number) {
  const toRader = bredde < 760;
  return { toRader, hoyde: toRader ? 132 : 80 };
}

// Fem snarveier på én rad, eller to jevne rader når vinduet blir smalere.
export function ipadSnarvei(plass: number, indeks: number, gap: number) {
  const kolonner = plass >= 900 ? 5 : indeks < 3 ? 3 : 2;
  return (plass - (kolonner - 1) * gap) / kolonner;
}
