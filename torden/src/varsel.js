// Skjold Torden · varselet satt sammen: nå, periodene (00–06, 06–12, 12–18, 18–00), time for time og dag for dag.
// Rene funksjoner over tidene fra tolkVarsel() (src/met.js). Testet i test/perioder.test.js.
'use strict';
const { lokal, fraLokal, plussDager } = require('./tid');
const { harTime, symbolTekst, vekt, delSymbol, vindNavn, retningNavn, følesSom, avrund } = require('./met');

const PERIODER = [[0, 6], [6, 12], [12, 18], [18, 24]];
const sum = l => l.reduce((a, b) => a + b, 0);
const maks = l => (l.length ? Math.max(...l) : null);
const minst = l => (l.length ? Math.min(...l) : null);
const tall = l => l.filter(v => typeof v === 'number' && Number.isFinite(v));
const r1 = v => avrund(v, 1);

/** Det viktigste symbolet blant flere (mest nedbør og torden vinner; ellers det vanligste). */
function viktigsteSymbol(koder) {
  const k = koder.filter(Boolean);
  if (!k.length) return null;
  const tell = new Map();
  for (const x of k) tell.set(x, (tell.get(x) || 0) + 1);
  return [...tell.keys()].sort((a, b) => (vekt(b) - vekt(a)) || (tell.get(b) - tell.get(a)))[0];
}

/** Tidssteget som starter nærmest et tidspunkt (innen ±90 minutter), for 6-timersblokkene. */
const stegVed = (tider, t) => {
  let best = null;
  for (const x of tider) if (x.t6 && Math.abs(x.tid - t) <= 90 * 60e3 && (!best || Math.abs(x.tid - t) < Math.abs(best.tid - t))) best = x;
  return best;
};

/**
 * Én periode fra «fra» til «til» (ms). Har varselet timeverdier for hele perioden, regnes alt ut fra timene:
 * høyeste temperatur, summen av nedbøren (med intervallet min–maks), sterkeste vind og kast, og symbolet for 6 timer
 * fra MET. Ellers brukes 6-timersblokken som starter nærmest.
 */
function periode(tider, fra, til) {
  const timer = tider.filter(t => t.tid >= fra && t.tid < til);
  const steg = stegVed(tider, fra);
  const heleTimer = timer.length >= (til - fra) / 3600e3 - 0.5 && timer.every(harTime);
  if (!timer.length && !steg) return null;
  let temp, nedbør, nMin, nMaks, vind, kast, retning, sjanse, symbol;
  if (heleTimer) {
    const tmp = tall(timer.map(t => t.temp));
    temp = maks(tmp);
    nedbør = sum(tall(timer.map(t => t.t1.nedbør)));
    nMin = sum(tall(timer.map(t => t.t1.min ?? t.t1.nedbør)));
    nMaks = sum(tall(timer.map(t => t.t1.maks ?? t.t1.nedbør)));
    const sterkest = timer.reduce((a, b) => ((b.vind ?? -1) > (a.vind ?? -1) ? b : a));
    vind = sterkest.vind; retning = sterkest.retning; kast = maks(tall(timer.map(t => t.kast)));
    sjanse = maks(tall(timer.map(t => t.t1.sjanse)));
    symbol = (steg && steg.t6 && steg.t6.symbol) || viktigsteSymbol(timer.map(t => t.t1.symbol));
  } else {
    const b = (steg || timer[0]).t6 || {};
    const instant = [steg || timer[0], ...timer].filter(Boolean);
    temp = b.tmaks ?? maks(tall(instant.map(t => t.temp)));
    nedbør = b.nedbør ?? 0; nMin = b.min ?? nedbør; nMaks = b.maks ?? nedbør;
    const sterkest = instant.reduce((a, x) => ((x.vind ?? -1) > (a.vind ?? -1) ? x : a));
    vind = sterkest.vind; retning = sterkest.retning; kast = maks(tall(instant.map(t => t.kast)));
    sjanse = b.sjanse ?? null; symbol = b.symbol || null;
  }
  return { fra, til, symbol, tekst: symbolTekst(symbol), temp: temp === null ? null : Math.round(temp), tmin: minst(tall(timer.map(t => t.temp))),
    nedbør: r1(nedbør), nedbørMin: r1(nMin), nedbørMaks: r1(nMaks), sjanse, vind: vind === null ? null : Math.round(vind), kast: kast === null ? null : Math.round(kast), retning };
}

/**
 * Periodene dag for dag: [{ dato, perioder: [{ navn: '00–06', … }] }]. Perioder som er over, tas ikke med.
 * dager: hvor mange dager (standard 10).
 */
function perioder(varsel, { tz = 'Europe/Oslo', nå = Date.now(), dager = 10 } = {}) {
  const tider = varsel.tider;
  if (!tider.length) return [];
  const slutt = tider[tider.length - 1].tid + 6 * 3600e3;
  const ut = [];
  let dato = lokal(nå, tz).dato;
  for (let i = 0; i < dager; i++, dato = plussDager(dato, 1)) {
    const liste = [];
    for (const [a, b] of PERIODER) {
      const fra = fraLokal(dato, a, tz), til = fraLokal(b === 24 ? plussDager(dato, 1) : dato, b % 24, tz);
      if (til <= nå || fra >= slutt) continue;
      const p = periode(tider, fra, til);
      if (p) liste.push({ navn: String(a).padStart(2, '0') + '–' + String(b % 24).padStart(2, '0'), ...p });
    }
    if (liste.length) ut.push({ dato, perioder: liste });
  }
  return ut;
}

/** Time for time for én dato. Der varselet bare har 6-timersblokker, kommer de som rader på seks timer. */
function timer(varsel, dato, { tz = 'Europe/Oslo', nå = Date.now() } = {}) {
  const fra = fraLokal(dato, 0, tz), til = fraLokal(plussDager(dato, 1), 0, tz);
  return varsel.tider.filter(t => t.tid >= fra && t.tid < til && t.tid >= nå - 3600e3).map(t => {
    const b = harTime(t) ? t.t1 : t.t6 || {};
    return { tid: t.tid, timer: harTime(t) ? 1 : 6, symbol: b.symbol || null, temp: t.temp === null ? null : Math.round(t.temp), nedbør: r1(b.nedbør ?? 0),
      nedbørMin: r1(b.min ?? b.nedbør ?? 0), nedbørMaks: r1(b.maks ?? b.nedbør ?? 0), sjanse: b.sjanse ?? null,
      vind: t.vind === null ? null : Math.round(t.vind), kast: t.kast === null ? null : Math.round(t.kast), retning: t.retning, uv: t.uv, fukt: t.fukt, sky: t.sky };
  });
}

/** Dag for dag fra MET: laveste og høyeste temperatur, symbol for dagen, nedbør og sannsynlighet for nedbør. */
function dager(varsel, { tz = 'Europe/Oslo', nå = Date.now() } = {}) {
  const tider = varsel.tider, ut = [];
  if (!tider.length) return ut;
  let dato = lokal(nå, tz).dato;
  const sist = lokal(tider[tider.length - 1].tid, tz).dato;
  while (dato <= sist) {
    const fra = fraLokal(dato, 0, tz), til = fraLokal(plussDager(dato, 1), 0, tz);
    const iDag = tider.filter(t => t.tid >= fra && t.tid < til);
    const temps = tall(iDag.flatMap(t => (harTime(t) ? [t.temp] : [t.temp, t.t6 && t.t6.tmin, t.t6 && t.t6.tmaks])));
    // Nedbøren: timeverdier der de finnes, ellers 6-timersblokkene som starter i døgnet.
    let ned = 0, sjanse = [];
    let dekket = fra;
    for (const t of iDag) {
      if (t.tid < dekket) continue;
      if (harTime(t)) { ned += t.t1.nedbør || 0; dekket = t.tid + 3600e3; if (t.t1.sjanse !== null) sjanse.push(t.t1.sjanse) }
      else if (t.t6) { ned += t.t6.nedbør || 0; dekket = t.tid + 6 * 3600e3; if (t.t6.sjanse !== null) sjanse.push(t.t6.sjanse) }
    }
    // Symbolet for dagen: 6-timersblokken som starter rundt kl. 12, ellers kl. 06, ellers det viktigste i døgnet.
    const midt = stegVed(tider, fraLokal(dato, 12, tz)) || stegVed(tider, fraLokal(dato, 6, tz));
    const symbol = (midt && midt.t6.symbol) || viktigsteSymbol(iDag.map(t => (t.t1 || t.t6 || {}).symbol));
    if (temps.length && (dekket >= til - 3 * 3600e3 || iDag.length >= 2)) {
      ut.push({ dato, symbol, tekst: symbolTekst(symbol), tmin: Math.round(Math.min(...temps)), tmaks: Math.round(Math.max(...temps)),
        nedbør: r1(ned), sjanse: sjanse.length ? Math.round(Math.max(...sjanse)) : null,
        vind: Math.round(maks(tall(iDag.map(t => t.vind))) ?? 0), kilde: 'met' });
    }
    dato = plussDager(dato, 1);
  }
  return ut;
}

/** Akkurat nå: det første tidssteget som ikke er over, med «føles som», vindnavn og retning. */
function nå(varsel, { nå: t = Date.now() } = {}) {
  const tider = varsel.tider;
  const x = tider.find(s => s.tid + 3600e3 > t) || tider[tider.length - 1];
  if (!x) return null;
  const b = x.t1 || x.t6 || {};
  return { tid: x.tid, temp: x.temp === null ? null : Math.round(x.temp), tempNøyaktig: x.temp, følesSom: følesSom(x.temp, x.vind), symbol: b.symbol || null, tekst: symbolTekst(b.symbol),
    vind: x.vind, kast: x.kast, retning: x.retning, vindNavn: vindNavn(x.vind), fra: retningNavn(x.retning), fukt: x.fukt, trykk: x.trykk, sky: x.sky, uv: x.uv, duggpunkt: x.duggpunkt,
    nedbør: b.nedbør ?? 0 };
}

// ── teksten om været ─────────────────────────────────────────────────────────
const DEL = [[0, 6, 'i natt'], [6, 12, 'i formiddag'], [12, 18, 'i ettermiddag'], [18, 24, 'i kveld']];
const DEL_I_MORGEN = { 'i natt': 'natt til i morgen', 'i formiddag': 'i morgen formiddag', 'i ettermiddag': 'i morgen ettermiddag', 'i kveld': 'i morgen kveld' };
const enkel = kode => { const s = delSymbol(kode); return s.grunn ? (s.grunn.replace(/^(light|heavy)/, '').replace(/showers$/, '')) + (s.torden ? '+t' : '') : '' };

/**
 * En kort tekst om de neste 18 timene, f.eks. «Delvis skyet i kveld. Snø i morgen formiddag.».
 * Like deler etter hverandre slås sammen («Skyet i kveld og natt til i morgen.»).
 */
function beskrivelse(varsel, { tz = 'Europe/Oslo', nå: t = Date.now() } = {}) {
  const deler = [];
  const iDag = lokal(t, tz).dato;
  let dato = iDag;
  for (let n = 0; n < 8 && deler.length < 3; n++) {
    const [a, b, navn] = DEL[n % 4];
    if (n === 4) dato = plussDager(iDag, 1);
    const fra = fraLokal(dato, a, tz), til = fraLokal(b === 24 ? plussDager(dato, 1) : dato, b % 24, tz);
    if (til <= t) continue;
    const p = periode(varsel.tider, Math.max(fra, t - 3600e3), til);
    if (!p || !p.symbol) continue;
    deler.push({ når: n >= 4 ? DEL_I_MORGEN[navn] : navn, symbol: p.symbol });
  }
  if (!deler.length) return '';
  const grupper = [];
  for (const d of deler) {
    const g = grupper[grupper.length - 1];
    if (g && enkel(g.symbol) === enkel(d.symbol)) g.når.push(d.når);
    else grupper.push({ symbol: d.symbol, når: [d.når] });
  }
  return grupper.map(g => symbolTekst(g.symbol) + ' ' + g.når.join(' og ') + '.').join(' ');
}

// ── 21 dager: MET først, så ensemblet fra Open-Meteo ─────────────────────────
/**
 * Ensemble-svaret fra Open-Meteo (timeformat=unixtime) → dager med median for laveste og høyeste temperatur og
 * sannsynlighet for nedbør (andelen medlemmer med minst 0,5 mm i døgnet).
 */
function ensembleDager(svar, { tz = 'Europe/Oslo' } = {}) {
  const h = (svar && svar.hourly) || {};
  const tider = (h.time || []).map(s => s * 1000);
  const medlemmer = k => Object.keys(h).filter(n => n === k || n.startsWith(k + '_member'));
  const tempNøkler = medlemmer('temperature_2m'), nedNøkler = medlemmer('precipitation');
  const perDag = new Map();
  tider.forEach((t, i) => { const d = lokal(t, tz).dato; if (!perDag.has(d)) perDag.set(d, []); perDag.get(d).push(i) });
  const median = l => { const s = [...l].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null };
  const ut = [];
  for (const [dato, idx] of perDag) {
    if (idx.length < 20) continue;   // halve døgn i endene
    const tmin = [], tmaks = [], ned = [];
    for (const k of tempNøkler) { const v = tall(idx.map(i => h[k][i])); if (v.length) { tmin.push(Math.min(...v)); tmaks.push(Math.max(...v)) } }
    for (const k of nedNøkler) { const v = tall(idx.map(i => h[k][i])); if (v.length) ned.push(sum(v)) }
    if (!tmin.length) continue;
    ut.push({ dato, symbol: null, tmin: Math.round(median(tmin)), tmaks: Math.round(median(tmaks)), nedbør: r1(median(ned) ?? 0),
      sjanse: ned.length ? Math.round((ned.filter(v => v >= 0.5).length / ned.length) * 100) : null, kilde: 'ensemble' });
  }
  return ut;
}

/** Dagene fra MET Subseasonal (tolkLangtid i src/met.js) i samme form som de andre dagene. */
function metLangtidDager(serie) {
  return (serie || []).map(d => ({ dato: d.dato, symbol: null, tmin: Math.round(d.tmin), tmaks: Math.round(d.tmaks), nedbør: r1(d.nedbør),
    sjanse: d.sjanse === null ? null : Math.round(d.sjanse), kilde: 'met-langtid' }));
}

/** MET-dagene først; dagene etter MET fylles med ensemblet, til sammen høyst «antall» dager. */
function langtid(metDager, ensemble, antall = 21) {
  const ut = [...metDager];
  const siste = ut.length ? ut[ut.length - 1].dato : '';
  for (const d of ensemble) if (d.dato > siste && ut.length < antall) ut.push(d);
  return ut.slice(0, antall);
}

module.exports = { perioder, periode, timer, dager, nå, beskrivelse, ensembleDager, metLangtidDager, langtid, viktigsteSymbol, PERIODER };
