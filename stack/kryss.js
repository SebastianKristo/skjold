// Vern mot forespørsler fra andre nettsider (CSRF).
// Stack er åpen på hjemmenettet, og proxyen setter inn hemmelighetene (${NAVN}) i adressene den henter. Uten dette
// vernet kunne en hvilken som helst nettside brukeren besøker, få nettleseren til å kalle /api/proxy på hjemmenettet
// (f.eks. med <img src="http://192.168.1.20:7575/api/proxy?url=https://ond.example/?k=${PLEX_TOKEN}">) og få
// hemmelighetene sendt ut. Nettleseren forteller hvor kallet kommer fra (Sec-Fetch-Site og Origin).
'use strict';

/** Kom forespørselen fra en annen nettside? Da avvises den (403). Apper og curl sender ingen av hodene. */
function fraAnnenSide(req) {
  const site = String(req.headers['sec-fetch-site'] || '');
  // same-origin: Stack selv. none: brukeren skrev adressen eller brukte et bokmerke.
  if (site === 'cross-site' || site === 'same-site') return true;
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    try {
      const o = new URL(origin);
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
      return o.host.toLowerCase() !== host;
    } catch (e) {
      return true;
    }
  }
  return origin === 'null';
}

/** En trygg sti å sende brukeren tilbake til etter innlogging: bare stier her, ikke «//vert» eller «/\vert». */
const tryggSti = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !/[\\\u0000-\u001f]/.test(v) ? v : '/');

module.exports = { fraAnnenSide, tryggSti };
