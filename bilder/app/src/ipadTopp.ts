/** Reserver plass til fanene og verktøyene også i delt visning. */
export function ipadTopp(bredde: number) {
  const toRader = bredde < 950;
  return { toRader, hoyde: toRader ? 132 : 80 };
}
