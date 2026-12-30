// Skjold Huske 6 · reglene for sveip. Samme tall som i designmodellen (swipe.js og motion.js). Kjører også på UI-tråden.
export const SVEIP = { start: 8, slett: 0.62, aapne: 40, hvile: 76, ut: 170, flytt: 255, vent: 110, krymp: 205, hold: 430, angre: 5000 }
/** Radens plass mens fingeren drar. Den kan aldri dras lenger enn sin egen bredde. */
export function plass(start: number, flyttet: number, bredde: number) {
  'worklet'
  return Math.min(bredde, Math.max(-bredde, start + flyttet))
}
export const klarTilSletting = (dx: number, bredde: number) => {
  'worklet'
  return bredde > 0 && Math.abs(dx) >= bredde * 0.62
}
/** Hva som skjer når fingeren slippes. Et avbrudd (anrop, rulling, systemet) sletter aldri. */
export function slipp(dx: number, bredde: number, avbrutt: boolean): { slett: boolean; hvile: number } {
  'worklet'
  if (avbrutt) return { slett: false, hvile: 0 }
  if (klarTilSletting(dx, bredde)) return { slett: true, hvile: 0 }
  return { slett: false, hvile: Math.abs(dx) >= 40 ? Math.sign(dx) * 76 : 0 }
}
