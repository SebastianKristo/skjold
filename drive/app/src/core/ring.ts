// Skjold-ringen: fem buer med klokka fra toppen. Hver bue har 72° plass og 7° mellomrom,
// og den første er sentrert øverst. Samme mål som i Skjold Bilder (bilder/app/src/components/SkjoldRing.tsx).

export const RING_COLORS = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'] as const;
export const RING_SLOT = 72;
export const RING_GAP = 7;

/** Målene for en ring på px piksler: tykkelse, luft mellom ring og bilde, og bildet inni. */
export function ringMetrics(px: number) {
  const thick = Math.max(2, Math.round(px / 18));
  const air = Math.max(1.5, Math.round(px / 28));
  const pad = thick + air;
  return { thick, air, pad, inner: px - 2 * pad };
}

/** Buene som strokeDasharray, med rotasjon (SVG starter klokka tre, toppen er −90°). */
export function ringArcs(px: number) {
  const { thick } = ringMetrics(px);
  const r = (px - thick) / 2;
  const circ = 2 * Math.PI * r;
  const arc = ((RING_SLOT - RING_GAP) / 360) * circ;
  return RING_COLORS.map((color, i) => ({
    color,
    rotate: -90 - (RING_SLOT - RING_GAP) / 2 + i * RING_SLOT,
    dash: `${arc} ${circ - arc}`,
    r,
  }));
}
