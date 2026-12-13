// Skjold-ringen rundt profilbilder: fem buer i fargene til Skjold-familien (Skriv, Notat, gull, Bilder, Media), med
// små åpninger mellom. Samme ring brukes i alle Skjold-appene. Startpunktet er øverst, med klokka.
export const RING_FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];

/** conic-gradient med fem buer og åpninger på `apning` grader. */
export function ringGradient(apning = 7): string {
  const del = 360 / RING_FARGER.length;
  const stopp = RING_FARGER.map((f, i) => {
    const a = i * del + apning / 2, b = (i + 1) * del - apning / 2;
    return `transparent ${a - apning / 2}deg ${a}deg, ${f} ${a}deg ${b}deg, transparent ${b}deg ${(i + 1) * del}deg`;
  });
  return `conic-gradient(from -${360 / RING_FARGER.length / 2}deg, ${stopp.join(', ')})`;
}

/** Stil for en rund ramme med Skjold-ringen. Bildet inni får `inner` som stil (luft mellom ring og bilde). */
export function ringStil(px: number, bakgrunn = 'var(--bg,#0b0b0c)') {
  const tykk = Math.max(2, Math.round(px / 18)), luft = Math.max(1.5, Math.round(px / 28));
  return {
    // Luften tegnes innenfor ringen (padding = ring + luft), så ringen er like tykk også på små bilder.
    ytre: `width:${px}px;height:${px}px;border-radius:50%;flex-shrink:0;padding:${tykk + luft}px;background:${ringGradient()};box-sizing:border-box;display:flex`,
    indre: `width:100%;height:100%;border-radius:50%;overflow:hidden;box-shadow:0 0 0 ${luft}px ${bakgrunn};display:flex;align-items:center;justify-content:center`,
  };
}
