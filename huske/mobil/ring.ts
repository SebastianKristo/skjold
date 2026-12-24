// Skjold-ringen: fem buer med klokka fra toppen. Hver bue har 72° plass og 7° mellomrom,
// og den første er sentrert øverst. Samme mål og farger som i Skjold Drive, Bilder og Musikk.

export const RING_FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'] as const
const PLASS = 72
const MELLOMROM = 7

/** Målene for en ring på px piksler: tykkelse, luft mellom ring og bilde, og bildet inni. */
export function ringMaal(px: number) {
  const tykk = Math.max(2, Math.round(px / 18))
  const luft = Math.max(1.5, Math.round(px / 28))
  return { tykk, luft, inni: px - 2 * (tykk + luft) }
}

/** Buene som strokeDasharray med rotasjon. SVG starter klokka tre, så toppen er −90°. */
export function ringBuer(px: number) {
  const { tykk } = ringMaal(px)
  const r = (px - tykk) / 2
  const omkrets = 2 * Math.PI * r
  const bue = ((PLASS - MELLOMROM) / 360) * omkrets
  return RING_FARGER.map((farge, i) => ({
    farge,
    r,
    strek: [bue, omkrets - bue],
    roter: -90 - (PLASS - MELLOMROM) / 2 + i * PLASS,
  }))
}

/** Ringen vises bare for en Skjold-økt: tilkoblet og med lest profil. Lokal bruk og demo får ingen ring. */
export function harRing(identitet: unknown, tilkobling: unknown) {
  return Boolean(identitet && tilkobling)
}
