// YouTube Music teller unike personer på tvers av lyd og video.
export function artistPublikum(tekst?: string) {
  if (!tekst) return tekst;
  const treff = tekst.trim().match(/^([\d.,\s]+?)\s*(mill?\.?|millioner|million|mrd\.?|b|m|k|tn\.?|tusen)?\s*(?:månedlig målgruppe|månedlige lyttere|monthly (?:audience|listeners))$/i);
  if (!treff) return tekst;
  const enhet = treff[2]?.toLowerCase();
  const suffiks = !enhet ? '' : /^(b|mrd)/.test(enhet) ? ' mrd.' : enhet.startsWith('m') ? ' mill.' : ' tusen';
  const tall = treff[1].trim().replace(/(\d),(?=\d{3}\b)/g, '$1 ').replace('.', ',');
  return tall + suffiks + ' lyttere og seere per måned';
}
