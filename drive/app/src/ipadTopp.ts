/** Samme rad i begge retninger. Gi fanene plass også ved flervalg. */
export function ipadTopp(bredde: number, velger = false) {
  return {
    hoyde: 80,
    marg: bredde < 760 ? 10 : 20,
    faneLuft: bredde < 760 ? 7 : bredde < 1150 ? 10 : 14,
    visVerktoy: !velger || bredde >= 950,
  };
}
