// Skjold Torden · henting fra kildene med cache.
//
// Kravene fra MET Norway (api.met.no/doc/TermsOfService) gjelder for alle kildene her:
// - User-Agent som sier hvem vi er, med en lenke til repoet (aldri eierens e-post).
// - Cache: et svar brukes til tiden i Expires. Etterpå spør vi med If-Modified-Since, og 304 forlenger det vi har.
// - Høyst fire desimaler i koordinatene (rund4).
// - Samme adresse hentes bare én gang om gangen, selv om mange spør samtidig.
// Svarer ikke kilden, brukes det forrige svaret (merket gammel), så appen viser noe i stedet for en feil.
'use strict';

const UA = 'SkjoldTorden/0.1 (+https://github.com/SebastianKristo/skjold)';

class KildeFeil extends Error {
  constructor(melding, { status = 502, kilde = '' } = {}) { super(melding); this.status = status; this.kilde = kilde }
}

/** Høyst fire desimaler, som MET krever. */
const rund4 = x => Math.round(Number(x) * 1e4) / 1e4;

/** Utløpstiden fra Expires (eller Cache-Control: max-age). Mangler begge, brukes standard. Aldri kortere enn minMs. */
function utløpFra(hoder, nå, { standardMs = 10 * 60e3, minMs = 60e3, maksMs = 24 * 3600e3 } = {}) {
  let t = null;
  const cc = /max-age=(\d+)/.exec(String(hoder.get('cache-control') || ''));
  if (cc) t = nå + Number(cc[1]) * 1000;
  const ex = hoder.get('expires');
  if (ex) { const d = Date.parse(ex); if (Number.isFinite(d)) t = d }
  if (t === null) t = nå + standardMs;
  return Math.min(nå + maksMs, Math.max(nå + minMs, t));
}

/**
 * Lager henteren. Valg:
 * - store: cachen (src/db.js: store.cache)
 * - fetch: fetch-funksjonen (den falske i src/falsk.js i demo og tester)
 * - ua: User-Agent (standard UA over)
 * - nå: klokka (testene setter den)
 */
function lagHenter({ store, fetch: hent = fetch, ua = UA, nå = Date.now, log = () => {} } = {}) {
  const underveis = new Map();
  let antallKall = 0;

  async function hentNett(url, { hoder, kilde, standardMs, minMs, tidMs }) {
    const rad = store.cache.hent(url);
    const h = { 'User-Agent': ua, Accept: 'application/json', ...hoder };
    if (rad && rad.sistEndret) h['If-Modified-Since'] = rad.sistEndret;
    const gammel = () => ({ data: JSON.parse(rad.kropp), fraCache: true, gammel: true, hentet: rad.hentet });
    let r;
    antallKall++;
    try { r = await hent(url, { headers: h, signal: AbortSignal.timeout(tidMs) }) }
    catch (e) {
      log(`${kilde || 'kilde'}: ${e.message}`);
      if (rad) return gammel();
      throw new KildeFeil(`Får ikke kontakt med ${kilde || 'kilden'}.`, { status: 502, kilde });
    }
    const t = nå();
    const utløper = utløpFra(r.headers, t, { standardMs, minMs });
    if (r.status === 304 && rad) {
      store.cache.forleng(url, utløper);
      return { data: JSON.parse(rad.kropp), fraCache: true, hentet: rad.hentet };
    }
    // 203: MET sier at dette produktet er utdatert eller i beta. Vi logger det, men bruker svaret.
    if (r.status === 203) log(`${kilde}: 203 (utdatert eller beta) for ${url}`);
    if (r.status === 429 || r.status >= 500) { if (rad) return gammel() }
    if (!r.ok) {
      const tekst = await r.text().catch(() => '');
      throw new KildeFeil(`${kilde || 'Kilden'} svarte ${r.status}.`, { status: r.status === 404 || r.status === 422 || r.status === 400 ? 404 : 502, kilde, detalj: tekst.slice(0, 200) });
    }
    const kropp = await r.text();
    let data;
    try { data = JSON.parse(kropp) } catch (e) { if (rad) return gammel(); throw new KildeFeil(`${kilde || 'Kilden'} sendte noe vi ikke forstår.`, { kilde }) }
    store.cache.lagre(url, { kropp, status: r.status, utloper: utløper, sistEndret: r.headers.get('last-modified'), hentet: t });
    return { data, fraCache: false, hentet: t };
  }

  return {
    ua,
    /** JSON fra url. Fra cachen til Expires; deretter spør vi på nytt med If-Modified-Since. */
    async json(url, { hoder = {}, kilde = '', standardMs, minMs, tidMs = 12000 } = {}) {
      const rad = store.cache.hent(url);
      if (rad && rad.utloper > nå()) return { data: JSON.parse(rad.kropp), fraCache: true, hentet: rad.hentet };
      if (underveis.has(url)) return underveis.get(url);
      const p = hentNett(url, { hoder, kilde, standardMs, minMs, tidMs }).finally(() => underveis.delete(url));
      underveis.set(url, p);
      return p;
    },
    antallKall: () => antallKall,
  };
}

module.exports = { lagHenter, rund4, utløpFra, KildeFeil, UA };
