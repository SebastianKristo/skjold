// Skjold Torden · sammenligningen: to eller flere varsel side om side for samme sted og tid.
// Rene funksjoner over tidsserier { tid, temp, nedbør (mm siste time), vind, kast, retning }. Testet i test/sammenligning.test.js.
//
// Avvik regnes mot referansen (MET). Enigheten (0–100) bygger på spredningen mellom kildene:
//   temperatur: 0 °C spredning = 100, 6 °C eller mer = 0
//   nedbør:     om kildene er enige om tørt eller vått (0,2 mm), og hvor langt mengdene er fra hverandre
//   vind:       0 m/s spredning = 100, 8 m/s eller mer = 0
// Samlet: 45 % temperatur, 35 % nedbør og 20 % vind.
'use strict';
const { lokal, fraLokal, plussDager } = require('./tid');

const r1 = v => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const tall = l => l.filter(v => typeof v === 'number' && Number.isFinite(v));
const klem = v => Math.max(0, Math.min(1, v));
const spredning = l => { const v = tall(l); return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0 };

/** Enighet 0–100 for verdiene fra flere kilder (én verdi per kilde). */
function enighet({ temp = [], nedbør = [], vind = [] }) {
  const t = 1 - klem(spredning(temp) / 6);
  const n = tall(nedbør);
  let ned = 1;
  if (n.length > 1) {
    const våte = n.filter(v => v >= 0.2).length;
    const sammeTegn = våte === 0 || våte === n.length ? 1 : 1 - Math.min(våte, n.length - våte) / (n.length / 2);
    const mengde = våte ? 1 - klem(spredning(n) / Math.max(2, Math.max(...n))) : 1;
    ned = 0.6 * sammeTegn + 0.4 * mengde;
  }
  const v = 1 - klem(spredning(vind) / 8);
  return Math.round((0.45 * t + 0.35 * ned + 0.2 * v) * 100);
}
const enighetTekst = e => (e >= 80 ? 'Svært enige' : e >= 60 ? 'Ganske enige' : e >= 40 ? 'Litt uenige' : 'Uenige');

/** Verdien for en kilde i en periode: høyeste temperatur, summen av nedbøren, sterkeste vind og kast. */
function samle(serie, fra, til) {
  const x = serie.filter(p => p.tid >= fra && p.tid < til);
  if (!x.length) return null;
  const t = tall(x.map(p => p.temp)), v = tall(x.map(p => p.vind)), k = tall(x.map(p => p.kast));
  return { temp: t.length ? Math.round(Math.max(...t)) : null, nedbør: r1(tall(x.map(p => p.nedbør)).reduce((a, b) => a + b, 0)),
    vind: v.length ? Math.round(Math.max(...v)) : null, kast: k.length ? Math.round(Math.max(...k)) : null, timer: x.length };
}

/**
 * Sammenligner kildene. kilder: [{ id, navn, serie }] der den første er referansen (MET).
 * Gir { timer (de neste 48), perioder (00–06 … i tre døgn), kilder (snittavvik mot referansen), enighet (de neste 48 timene) }.
 */
function sammenlign(kilder, { tz = 'Europe/Oslo', nå = Date.now(), timerFrem = 48, døgn = 3 } = {}) {
  const ref = kilder[0];
  const start = Math.floor(nå / 3600e3) * 3600e3, slutt = start + timerFrem * 3600e3;
  const indeks = kilder.map(k => new Map(k.serie.map(p => [Math.round(p.tid / 3600e3), p])));

  // Time for time: verdiene fra hver kilde der alle har en verdi.
  const timer = [];
  for (let t = start; t < slutt; t += 3600e3) {
    const h = Math.round(t / 3600e3);
    const verdier = indeks.map(m => m.get(h) || null);
    if (!verdier[0]) continue;
    timer.push({ tid: t, verdier: verdier.map(v => v && { temp: r1(v.temp), nedbør: r1(v.nedbør), vind: r1(v.vind) }),
      enighet: enighet({ temp: verdier.map(v => v && v.temp), nedbør: verdier.map(v => v && v.nedbør), vind: verdier.map(v => v && v.vind) }) });
  }

  // Periodene: 00–06, 06–12, 12–18, 18–00.
  const perioder = [];
  let dato = lokal(nå, tz).dato;
  for (let d = 0; d < døgn; d++, dato = plussDager(dato, 1)) {
    for (const [a, b] of [[0, 6], [6, 12], [12, 18], [18, 24]]) {
      const fra = fraLokal(dato, a, tz), til = fraLokal(b === 24 ? plussDager(dato, 1) : dato, b % 24, tz);
      if (til <= nå) continue;
      const verdier = kilder.map(k => samle(k.serie, Math.max(fra, start), til));
      if (!verdier[0]) continue;
      const r = verdier[0];
      perioder.push({ dato, navn: String(a).padStart(2, '0') + '–' + String(b % 24).padStart(2, '0'), fra, til,
        verdier: verdier.map((v, i) => v && { ...v, avvik: i === 0 ? null : {
          temp: v.temp !== null && r.temp !== null ? v.temp - r.temp : null,
          nedbør: v.nedbør !== null && r.nedbør !== null ? r1(v.nedbør - r.nedbør) : null,
          vind: v.vind !== null && r.vind !== null ? v.vind - r.vind : null } }),
        enighet: enighet({ temp: verdier.map(v => v && v.temp), nedbør: verdier.map(v => v && v.nedbør), vind: verdier.map(v => v && v.vind) }) });
    }
  }

  // Snittavviket for hver kilde mot referansen (absolutt), over timene der begge har verdi.
  const oppsummering = kilder.map((k, i) => {
    if (i === 0) return { id: k.id, navn: k.navn, referanse: true };
    const par = timer.map(t => [t.verdier[0], t.verdier[i]]).filter(([a, b]) => a && b);
    const snitt = f => { const l = par.map(([a, b]) => (a[f] !== null && b[f] !== null ? Math.abs(b[f] - a[f]) : null)).filter(v => v !== null); return l.length ? r1(l.reduce((x, y) => x + y, 0) / l.length) : null };
    const skjevhet = f => { const l = par.map(([a, b]) => (a[f] !== null && b[f] !== null ? b[f] - a[f] : null)).filter(v => v !== null); return l.length ? r1(l.reduce((x, y) => x + y, 0) / l.length) : null };
    const nedSum = j => r1(par.reduce((s, p) => s + (p[j].nedbør || 0), 0));
    return { id: k.id, navn: k.navn, timer: par.length, temp: snitt('temp'), tempSkjevhet: skjevhet('temp'), vind: snitt('vind'), nedbør: snitt('nedbør'),
      nedbørSum: nedSum(1), nedbørSumRef: nedSum(0) };
  });

  const samlet = timer.length ? Math.round(timer.reduce((s, t) => s + t.enighet, 0) / timer.length) : null;
  return { referanse: ref && ref.id, kilder: oppsummering, timer, perioder, enighet: samlet, enighetTekst: samlet === null ? '' : enighetTekst(samlet) };
}

module.exports = { sammenlign, enighet, enighetTekst, samle };
