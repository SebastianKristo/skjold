// Mål vinduet på nytt ved rotasjon og Split View. Hold midten fri på Fold.
export function fjordLayout(bredde: number, hoyde: number, skrift = 1, ipad = false) {
  const brett = bredde >= 680;
  const kant = brett ? Math.min(84, Math.round(bredde * 0.055)) : 23;
  const mellom = Math.max(40, Math.round(bredde * 0.075));
  const kolonne = Math.min(460, Math.floor((bredde - kant * 2 - mellom) / 2));
  // Gi også den lengste knappen plass ved større tekst på en bred iPad.
  const delt = ipad
    ? brett && bredde >= hoyde && kolonne >= Math.max(320, 106 + 200 * skrift)
    : brett && bredde >= hoyde * 0.79 && skrift <= 1.35;
  const polstring = (ipad && brett) || delt ? (delt && kolonne < 400 ? 12 : 26) : 0;
  return { delt, brett, kant, mellom, kolonne, polstring };
}
