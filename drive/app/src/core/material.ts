// Fire faner med minst 48 dp hver. På smale skjermer flyttes «Ny» over linjen.
export function navigasjonsmål(bredde: number, skrift: number, harNy: boolean) {
  const kant = bredde < 360 ? 10 : 16;
  const høyde = 68 + Math.ceil(Math.max(0, Math.min(skrift, 1.6) - 1) * 18);
  const vedSiden = harNy && bredde - kant * 2 >= 68 + 4 * (skrift > 1.25 ? 68 : 56) + 12;
  const linje = Math.min(410, bredde - kant * 2 - (vedSiden ? 68 : 0));
  return { kant, høyde, vedSiden, linje, plass: høyde + 20 + (harNy && !vedSiden ? 72 : 0) };
}

// Åpen Fold og tilsvarende vinduer. Store nettbrett beholder den fulle sidestolpen.
export function androidOppsett(bredde: number, høyde: number) {
  if (bredde < 600 || høyde < 480) return 'telefon';
  return bredde < 1020 ? 'fold' : 'nettbrett';
}

export const foldBredde = 88;
