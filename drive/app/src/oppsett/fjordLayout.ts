// Bruk tilgjengelig vindu, også i Split View og ved utbretting. Hold midten fri på Fold.
export function fjordLayout(bredde: number, hoyde: number, skrift = 1) {
  const brett = bredde >= 680;
  const delt = brett && bredde >= hoyde * 0.79 && skrift <= 1.35;
  const kant = brett ? Math.min(84, Math.round(bredde * 0.055)) : 23;
  const mellom = Math.max(40, Math.round(bredde * 0.075));
  const kolonne = Math.min(460, Math.floor((bredde - kant * 2 - mellom) / 2));
  return { delt, brett, kant, mellom, kolonne };
}
