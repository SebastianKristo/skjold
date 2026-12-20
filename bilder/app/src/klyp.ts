// Finn nærmeste faktiske rutestørrelse. Flere nivåer kan ha samme antall
// kolonner på nettbrett. En liten dødgang hindrer utilsiktede skift.
export function klypeNivaa(kolonner: number[], fra: number, skala: number) {
  if (!Number.isFinite(skala) || skala <= 0 || Math.abs(skala - 1) < 0.07) return fra;
  const maal = kolonner[fra] / skala;
  let best = fra;
  for (let i = 0; i < kolonner.length; i++) {
    if (Math.abs(Math.log(kolonner[i] / maal)) < Math.abs(Math.log(kolonner[best] / maal))) best = i;
  }
  return best;
}

export function klypePosisjon(topp: number, andel: number, rute: number, finger: number, maks: number) {
  return Math.max(0, Math.min(maks, topp + andel * rute - finger));
}
