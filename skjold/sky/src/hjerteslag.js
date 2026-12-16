// Hjerteslaget: tidspunktene endres hver gang og telles ikke som en endring.
export const HJERTESLAG_LAGRE_SEK = 240;
function utenTider(srv) {
  const x = JSON.parse(JSON.stringify(srv || {}));
  delete x.sist; delete x.intervall; delete x.ipSett;
  if (x.helse) delete x.helse.t;
  if (x.oppdatering) delete x.oppdatering.t;
  if (x.bolig) delete x.bolig.ipSett;
  return JSON.stringify(x);
}
export const hjerteslagEndret = (gammel, ny) => utenTider(gammel) !== utenTider(ny);
