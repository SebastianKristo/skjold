// Skjold-ringen rundt profilbilder: fem buer i fargene til Skjold-familien, med små åpninger mellom.
// Samme ring som i de andre Skjold-appene (skjold/app/src/ring.ts): 72° per bue, 7° åpning, første bue sentrert øverst.
export const RING_FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];

/** conic-gradient med fem buer og åpninger på `apning` grader. */
export function ringGradient(apning = 7): string {
  const del = 360 / RING_FARGER.length;
  const stopp = RING_FARGER.map((f, i) => {
    const a = i * del + apning / 2;
    const b = (i + 1) * del - apning / 2;
    return `transparent ${a - apning / 2}deg ${a}deg, ${f} ${a}deg ${b}deg, transparent ${b}deg ${(i + 1) * del}deg`;
  });
  return `conic-gradient(from -${del / 2}deg, ${stopp.join(', ')})`;
}

/** Tykkelse og mellomrom for en ring rundt et bilde på `px` piksler. Padding = tykkelse + mellomrom. */
export function ringMaal(px: number) {
  const tykk = Math.max(2, Math.round(px / 18));
  const luft = Math.max(1.5, Math.round(px / 28));
  return { tykk, luft, padding: tykk + luft };
}
