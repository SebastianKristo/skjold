// Skjold Torden · nordlys: Kp-varselet fra NOAA SWPC, breddegraden, mørket og skydekket (MET) gir en enkel sjanse.
// Dette er et overslag, ikke et varsel fra NOAA. Testet i test/forhold.test.js.
'use strict';

/** Hvor høy Kp må være for at nordlyset kan sees på denne breddegraden (grovt: Tromsø ≈ 1, Trondheim ≈ 3, Oslo ≈ 4). */
const kpKrav = lat => Math.max(0, Math.min(9, Math.round(((66.5 - Math.abs(lat)) / 2.2 + 1) * 10) / 10));

/** Solhøyden i grader (enkel formel, godt nok til å si om det er mørkt). */
function solhøyde(ms, lat, lon) {
  const d = ms / 864e5 + 2440587.5 - 2451545.0;
  const g = ((357.529 + 0.98560028 * d) % 360) * Math.PI / 180;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * Math.PI / 180;
  const e = (23.439 - 0.00000036 * d) * Math.PI / 180;
  const dek = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const timevinkel = ((gmst * 15 + lon) * Math.PI / 180) - ra;
  const φ = lat * Math.PI / 180;
  return Math.asin(Math.sin(φ) * Math.sin(dek) + Math.cos(φ) * Math.cos(dek) * Math.cos(timevinkel)) * 180 / Math.PI;
}

const NIVÅ = ['Ingen', 'Lav', 'Middels', 'Høy'];

/**
 * Sjansen for nordlys de neste nettene. kp: [{ tid, kp }] (tre timer hver), skydekke: [{ tid, sky (%) }] fra MET.
 * Gir { krav, netter: [{ tid, kp, sky, mørkt, sjanse: 'Ingen'|'Lav'|'Middels'|'Høy' }], beste }.
 */
function nordlys({ kp = [], skydekke = [], lat, lon, nå = Date.now() }) {
  const krav = kpKrav(lat);
  const skyVed = t => { let b = null; for (const s of skydekke) if (!b || Math.abs(s.tid - t) < Math.abs(b.tid - t)) b = s; return b && Math.abs(b.tid - t) <= 3 * 3600e3 ? b.sky : null };
  const perioder = kp.filter(k => k.tid + 3 * 3600e3 > nå && k.tid < nå + 3 * 864e5).map(k => {
    const midt = k.tid + 1.5 * 3600e3;
    const mørkt = solhøyde(midt, lat, lon) < -6;
    const sky = skyVed(midt);
    const over = k.kp - krav;
    let n = !mørkt ? 0 : over >= 2 ? 3 : over >= 0.5 ? 2 : over >= -1 ? 1 : 0;
    if (n && sky !== null) n = sky >= 85 ? 0 : sky >= 60 ? Math.max(0, n - 1) : n;
    return { tid: k.tid, kp: Math.round(k.kp * 10) / 10, sky, mørkt, sjanse: NIVÅ[n], nivå: n };
  });
  const beste = perioder.reduce((a, b) => (!a || b.nivå > a.nivå || (b.nivå === a.nivå && b.kp > a.kp) ? b : a), null);
  return { krav, perioder, beste };
}

module.exports = { nordlys, kpKrav, solhøyde };
