export const faneHoyde = 56;
export const faneAvstand = 8;

/** Plass til Sora, aktivt ikon og tre trykkflater på minst 48 dp. */
export function androidFaner(bredde: number, skrift: number, valgt: number) {
  const plass = bredde - 24 - faneHoyde - faneAvstand - 16;
  const skala = Math.max(1, skrift);
  const kompakt = plass < 202 * skala + 24;
  const bredder = kompakt ? [56, 56, 56] : [68, 72, 86].map((b, i) => {
    const faktor = Math.min(skala * 226, plass - 24) / 226;
    return b * faktor + (valgt === i ? 24 : valgt < 0 ? 8 : 0);
  });
  return { kompakt, bredder, venstre: bredder.slice(0, Math.max(valgt, 0)).reduce((a, b) => a + b, 0) };
}

// Bruk vinduet, så delt skjerm og ytterdisplay får de samme fanene som en telefon.
export function androidSidebredde(bredde: number, hoyde: number): number {
  return bredde >= 600 && hoyde >= 480 ? 88 : 0;
}

// Vifta, mellomrommet og teksten får én felles størrelse når Fold endrer bredde.
// På svært smale vinduer vises bare vifta.
export function androidMerke(plass: number) {
  return plass < 12 * 9.4 ? 0 : Math.min(20, Math.floor(plass / 9.4));
}
