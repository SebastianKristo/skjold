// Skjold Torden · værsiden (som værsiden i Skjoldlab-appen): alt på én side i ett svar.
// MET Locationforecast er hovedkilden. Open-Meteo (beste modell) fyller det MET ikke har: passerte timer (i går og
// forrige uke), sikt, soltimer og timene etter at MET går over til 6-timers steg. ECMWF fra Open-Meteo brukes til
// «MET mot ECMWF». Sola og månen regnes ut her. Rene funksjoner, testet i test/vaerside.test.js.
'use strict';
const V = require('./varsel');
const { harTime, symbolTekst, følesSom: følesSomMet, avrund } = require('./met');
const { lokal, fraLokal, plussDager } = require('./tid');
const { solhøyde } = require('./nordlys');

const H = 3600e3;
const r1 = v => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const tall = l => l.filter(v => typeof v === 'number' && Number.isFinite(v));
const maks = l => { const t = tall(l); return t.length ? Math.max(...t) : null };
const minst = l => { const t = tall(l); return t.length ? Math.min(...t) : null };
const sum = l => tall(l).reduce((a, b) => a + b, 0);
const snitt = l => { const t = tall(l); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null };
const komma = v => String(r1(v) ?? 0).replace('.', ',');
const stor = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const ukedag = dato => UKEDAG[new Date(dato + 'T12:00:00Z').getUTCDay()];
const ogListe = l => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} og ${l[l.length - 1]}`);

// ── symbolene ────────────────────────────────────────────────────────────────
// WMO-koden fra Open-Meteo → MET-koden, så appene bare har én liste med symboler (og de egne tegningene).
const MED_TID = /^(clearsky|fair|partlycloudy)$|showers/;
function wmoSymbol(kode, dag = true) {
  if (kode == null || kode === '') return null;
  const c = Number(kode);
  if (!Number.isFinite(c)) return null;
  const g = c >= 96 ? 'heavyrainandthunder' : c === 95 ? 'rainandthunder' : c === 86 ? 'heavysnowshowers' : c === 85 ? 'lightsnowshowers'
    : c === 82 ? 'heavyrainshowers' : c === 81 ? 'rainshowers' : c === 80 ? 'lightrainshowers' : c === 77 ? 'lightsnow' : c === 75 ? 'heavysnow'
      : c === 73 ? 'snow' : c === 71 ? 'lightsnow' : c === 67 || c === 57 ? 'heavysleet' : c === 66 || c === 56 ? 'lightsleet' : c === 65 ? 'heavyrain'
        : c === 63 || c === 55 ? 'rain' : c === 61 || c === 53 || c === 51 ? 'lightrain' : c === 45 || c === 48 ? 'fog' : c === 3 ? 'cloudy'
          : c === 2 ? 'partlycloudy' : c === 1 ? 'fair' : 'clearsky';
  const grunn = g.replace('andthunder', '');
  return MED_TID.test(grunn) ? `${g}_${dag ? 'day' : 'night'}` : g;
}

// ── sola og månen ────────────────────────────────────────────────────────────
/** Soloppgang og solnedgang for en lokal dato (sola midt på skiva under −0,833°). Mørketid og midnattssol gir null. */
function solOppNed(dato, lat, lon, tz) {
  const fra = fraLokal(dato, 0, tz), til = fraLokal(plussDager(dato, 1), 0, tz), grense = -0.833, steg = 4 * 60e3;
  let opp = null, ned = null, høyest = -90, forrige = solhøyde(fra, lat, lon);
  for (let t = fra + steg; t <= til; t += steg) {
    const h = solhøyde(t, lat, lon);
    høyest = Math.max(høyest, h);
    const kryss = () => Math.round(t - steg + (steg * (grense - forrige)) / (h - forrige));
    if (forrige < grense && h >= grense && opp === null) opp = kryss();
    if (forrige >= grense && h < grense) ned = kryss();
    forrige = h;
  }
  const tilstand = opp || ned ? 'vanlig' : høyest > grense ? 'midnattssol' : 'mørketid';
  return { opp, ned, tilstand, lengdeMin: opp && ned && ned > opp ? Math.round((ned - opp) / 60e3) : tilstand === 'midnattssol' ? 1440 : tilstand === 'mørketid' ? 0 : null };
}

// Månefasen fra en kjent nymåne (6. januar 2000 kl. 18.14 UTC) og den midlere synodiske måneden.
const SYNODISK = 29.530588853, NY_REF = Date.UTC(2000, 0, 6, 18, 14);
/** { fase (0 = ny, 0,5 = full), belyst (%), navn, nesteFull, nesteNy (datoer i tidssonen) }. */
function måne(ms, tz = 'Europe/Oslo') {
  const fase = ((((ms - NY_REF) / 864e5) % SYNODISK) + SYNODISK) % SYNODISK / SYNODISK;
  const belyst = Math.round(((1 - Math.cos(2 * Math.PI * fase)) / 2) * 100);
  const navn = fase < 0.03 || fase > 0.97 ? 'Nymåne' : fase < 0.22 ? 'Voksende sigd' : fase < 0.28 ? 'Første kvarter' : fase < 0.47 ? 'Voksende måne'
    : fase < 0.53 ? 'Fullmåne' : fase < 0.72 ? 'Minkende måne' : fase < 0.78 ? 'Siste kvarter' : 'Minkende sigd';
  const om = mål => lokal(ms + ((((mål - fase) % 1) + 1) % 1 || 1) * SYNODISK * 864e5, tz).dato;
  return { fase: Math.round(fase * 1000) / 1000, belyst, navn, nesteFull: om(0.5), nesteNy: om(0) };
}

// ── timene ───────────────────────────────────────────────────────────────────
const TALLFELT = ['temp', 'følesSom', 'vind', 'kast', 'fukt', 'trykk', 'uv'];

/** Fyller hull mellom to kjente verdier (lineært). Endene fylles ikke, så en dag uten data forblir tom. */
function fyllHull(timer, felt) {
  let sist = -1;
  for (let i = 0; i < timer.length; i++) {
    const v = timer[i][felt];
    if (v === null || v === undefined) continue;
    if (sist >= 0 && i - sist > 1 && i - sist <= 12) {
      const a = timer[sist][felt];
      for (let k = sist + 1; k < i; k++) timer[k][felt] = r1(a + ((v - a) * (k - sist)) / (i - sist));
    }
    sist = i;
  }
}

/**
 * Time for time fra og med «fra» (dato) og «antall» dager: MET der MET har timeverdier, ellers Open-Meteo, ellers
 * 6-timersblokkene fra MET (nedbøren delt på seks). Gir [{ tid, dato, time, temp, følesSom, symbol, nedbør, sjanse, vind,
 * kast, retning, fukt, trykk, uv, sikt (km), sol (sekunder), dag, kilde }].
 */
function slåSammen(varsel, fyll, { fra, antall, tz, lat, lon }) {
  const nøkkel = t => Math.round(t / H);
  const met = new Map(), blokk = new Map();
  for (const t of varsel.tider) {
    if (harTime(t)) met.set(nøkkel(t.tid), t);
    else if (t.t6) for (let k = 0; k < 6; k++) if (!blokk.has(nøkkel(t.tid) + k)) blokk.set(nøkkel(t.tid) + k, { t, først: k === 0 });
  }
  const om = new Map((fyll || []).map(x => [nøkkel(x.tid), x]));
  const ut = [];
  for (let d = 0; d < antall; d++) {
    const dato = plussDager(fra, d);
    const start = fraLokal(dato, 0, tz), slutt = fraLokal(plussDager(dato, 1), 0, tz);
    for (let t = start; t < slutt; t += H) {
      const k = nøkkel(t), m = met.get(k), o = om.get(k), b = !m && !o ? blokk.get(k) : null;
      const dag = solhøyde(t + H / 2, lat, lon) > -0.833;
      const x = { tid: t, dato, time: lokal(t, tz).time, temp: null, følesSom: null, symbol: null, nedbør: null, sjanse: null, vind: null, kast: null, retning: null,
        fukt: null, trykk: null, uv: null, sikt: null, sol: null, dag, kilde: null };
      if (m) {
        Object.assign(x, { temp: r1(m.temp), følesSom: følesSomMet(m.temp, m.vind), symbol: m.t1.symbol, nedbør: r1(m.t1.nedbør ?? 0), sjanse: m.t1.sjanse,
          vind: r1(m.vind), kast: r1(m.kast), retning: m.retning, fukt: m.fukt === null ? null : Math.round(m.fukt), trykk: r1(m.trykk), uv: r1(m.uv), kilde: 'met' });
      } else if (o) {
        Object.assign(x, { temp: r1(o.temp), følesSom: o.følesSom === null || o.følesSom === undefined ? følesSomMet(o.temp, o.vind) : Math.round(o.følesSom),
          symbol: wmoSymbol(o.kode, dag), nedbør: r1(o.nedbør ?? 0), sjanse: o.sjanse ?? null, vind: r1(o.vind), kast: r1(o.kast), retning: o.retning ?? null,
          fukt: o.fukt === null || o.fukt === undefined ? null : Math.round(o.fukt), trykk: r1(o.trykk), uv: r1(o.uv), kilde: 'openmeteo' });
      } else if (b) {
        const t6 = b.t.t6;
        Object.assign(x, { symbol: t6.symbol, nedbør: r1((t6.nedbør ?? 0) / 6), sjanse: t6.sjanse, retning: b.t.retning, kilde: 'met' });
        if (b.først) Object.assign(x, { temp: r1(b.t.temp), følesSom: følesSomMet(b.t.temp, b.t.vind), vind: r1(b.t.vind), kast: r1(b.t.kast), fukt: b.t.fukt === null ? null : Math.round(b.t.fukt), trykk: r1(b.t.trykk), uv: r1(b.t.uv) });
      }
      if (o) { x.sikt = o.sikt === null || o.sikt === undefined ? null : r1(o.sikt / 1000); x.sol = o.sol ?? null }
      ut.push(x);
    }
  }
  for (const f of TALLFELT) fyllHull(ut, f);
  return ut;
}

// ── Glimt · ukas vær ─────────────────────────────────────────────────────────
// Tre figurer med hver sin stemme: Sky (den rolige), Ugle (tallknuseren) og Spire (ut og lek). Regelbasert tekst, ikke KI.
const FIGURER = [{ id: 'sky', navn: 'Sky', om: 'den rolige' }, { id: 'ugle', navn: 'Ugle', om: 'tallknuseren' }, { id: 'spire', navn: 'Spire', om: 'ut og lek' }];
const klær = m => (m < 3 ? 'Vinterjakke, lue og votter' : m < 8 ? 'Varm jakke og skjerf' : m < 13 ? 'Lett jakke eller ullgenser' : m < 18 ? 'Genser holder' : 'T-skjorte-vær');
const fortegn = v => (v > 0 ? `+${komma(v)}` : v < 0 ? `−${komma(-v)}` : '±0');

/** En uke: snittet av maks og min, nedbør, soltimer og regndager. */
function uka(dager) {
  if (!dager.length || dager.every(d => d.maks === null)) return null;
  const gMaks = snitt(dager.map(d => d.maks)), gMin = snitt(dager.map(d => d.min));
  const sol = dager.some(d => d.sol !== null) ? sum(dager.map(d => d.sol)) : null;
  return { snitt: r1(((gMaks ?? 0) + (gMin ?? gMaks ?? 0)) / 2), snittMaks: r1(gMaks), nedbør: r1(sum(dager.map(d => d.mm))), sol: sol === null ? null : r1(sol),
    regndager: dager.filter(d => (d.mm ?? 0) >= 1).length, dager };
}

/**
 * Ukas vær for alle tre figurene. denne: de sju dagene fra i dag, forrige: de sju før (kan mangle).
 * Hver dag: { dato, maks, min, mm, sol (timer), vind }. Gir { figurer, sky: { tekst, tall, rader }, ugle, spire }.
 */
function ukasVær(denne, forrige, { iDag }) {
  const nå = uka(denne), før = uka(forrige || []);
  if (!nå) return null;
  const poeng = d => (d.maks ?? -99) - 1.5 * (d.mm ?? 0) - 0.4 * (d.vind ?? 0) + 0.3 * (d.sol ?? 0);
  const beste = denne.filter(d => d.maks !== null).reduce((a, d) => (!a || poeng(d) > poeng(a) ? d : a), null);
  const dagNavn = d => (d.dato === iDag ? 'i dag' : d.dato === plussDager(iDag, 1) ? 'i morgen' : ukedag(d.dato));
  const våte = denne.filter(d => (d.mm ?? 0) >= 1);
  const paraply = våte.length ? ogListe(våte.map(dagNavn)) : 'ingen dager';
  const klesråd = klær(nå.snittMaks ?? 0);
  const besteTekst = beste ? `${dagNavn(beste)} med ${Math.round(beste.maks)}°${(beste.sol ?? 0) >= 3 ? ' og sol' : (beste.mm ?? 0) < 0.5 ? ' og opphold' : `, ${komma(beste.mm)} mm`}` : '–';
  const diff = før ? r1(nå.snitt - før.snitt) : null;
  const tekster = {
    sky: (() => {
      const varm = diff === null ? '' : diff >= 0.5 ? 'litt varmere enn forrige uke' : diff <= -0.5 ? 'litt kaldere enn forrige uke' : 'omtrent like varm som forrige uke';
      return `${varm ? `Uka blir ${varm}. ` : ''}Snittet ligger rundt ${Math.round(nå.snitt)}° denne uka. ${våte.length ? `Nedbør ${paraply}` : 'Ingen våte dager'}, og ${beste ? dagNavn(beste) : 'i dag'} ser finest ut.`;
    })(),
    ugle: `Snittet denne uka er ${komma(nå.snitt)}°${diff !== null ? ` (${fortegn(diff)}° mot forrige uke)` : ''}. Nedbør ${komma(nå.nedbør)} mm${før ? ` mot ${komma(før.nedbør)} mm` : ''}${nå.sol !== null ? `, sol ${Math.round(nå.sol)} t${før && før.sol !== null ? ` mot ${Math.round(før.sol)} t` : ''}` : ''}. Nedbør ${nå.regndager} av ${denne.length} dager.`,
    spire: `Beste dag ute er ${besteTekst}. ${våte.length ? `Ta med paraply ${paraply}.` : 'Paraplyen kan bli hjemme.'} ${klesråd}.`,
  };
  const tallRad = [
    ['TEMP', diff !== null ? `${fortegn(diff)}°` : `${komma(nå.snitt)}°`, diff !== null ? 'mot forrige uke' : 'snitt denne uka'],
    ['NEDBØR', `${komma(nå.nedbør)} mm`, `forrige: ${før ? `${komma(før.nedbør)} mm` : '–'}`],
    ['SOL', nå.sol !== null ? `${Math.round(nå.sol)} t` : '–', `forrige: ${før && før.sol !== null ? `${Math.round(før.sol)} t` : '–'}`],
  ];
  const rader = [['Beste dag ute', stor(besteTekst)], ['Paraply', stor(paraply)], ['Klær', klesråd]];
  const ut = { figurer: FIGURER };
  for (const f of FIGURER) ut[f.id] = { tekst: tekster[f.id], tall: tallRad, rader };
  return ut;
}

// ── værsiden ─────────────────────────────────────────────────────────────────
/**
 * Hele værsiden. varsel: tolkVarsel(), fyll: Open-Meteo time for time (eller null), sol: MET Sunrise for i dag (eller null).
 */
function byggVærside({ varsel, fyll = null, sol = null, farevarsler = [], tz = 'Europe/Oslo', nå = Date.now(), lat, lon }) {
  const iDag = lokal(nå, tz).dato;
  const timer = slåSammen(varsel, fyll, { fra: plussDager(iDag, -7), antall: 14, tz, lat, lon });
  const perDato = new Map();
  for (const t of timer) { if (!perDato.has(t.dato)) perDato.set(t.dato, []); perDato.get(t.dato).push(t) }
  const metDager = new Map(V.dager(varsel, { tz, nå }).map(d => [d.dato, d]));
  const n = V.nå(varsel, { nå });
  const iNå = timer.findIndex(t => t.tid + H > nå);
  const slot = iNå >= 0 ? timer[iNå] : null;

  const dager = [];
  for (let i = 0; i < 7; i++) {
    const dato = plussDager(iDag, i), ht = perDato.get(dato) || [], m = metDager.get(dato);
    const passert = i === 0 ? ht.filter(t => t.tid + H <= nå).map(t => t.temp) : [];
    const temps = ht.map(t => t.temp);
    if (!m && !tall(temps).length) continue;
    const s = i === 0 && sol ? sol : solOppNed(dato, lat, lon, tz);
    const midt = ht.find(t => t.time === 12) || ht[Math.floor(ht.length / 2)];
    const mf = måne(fraLokal(dato, 12, tz), tz);
    dager.push({ dato,
      tmaks: m ? Math.round(maks([m.tmaks, ...passert])) : Math.round(maks(temps)), tmin: m ? Math.round(minst([m.tmin, ...passert])) : Math.round(minst(temps)),
      symbol: ((m && m.symbol) || (midt && midt.symbol) || '').replace('_night', '_day') || null,
      nedbør: m ? m.nedbør : r1(sum(ht.map(t => t.nedbør))), sjanse: m && m.sjanse !== null ? m.sjanse : maks(ht.map(t => t.sjanse)),
      vindMaks: r1(maks(ht.map(t => t.vind))), kastMaks: r1(maks(ht.map(t => t.kast))), uvMaks: r1(maks(ht.map(t => t.uv))),
      opp: s.opp ?? null, ned: s.ned ?? null, soltilstand: s.tilstand ?? null, dagslengde: s.lengdeMin ?? null,
      måne: { fase: mf.fase, belyst: mf.belyst, navn: mf.navn },
      timer: ht.map(({ dato: _d, ...t }) => t) });
  }
  for (const d of dager) d.tekst = symbolTekst(d.symbol);

  const iGårT = perDato.get(plussDager(iDag, -1)) || [];
  const iGår = tall(iGårT.map(t => t.temp)).length >= 12
    ? { tmaks: Math.round(maks(iGårT.map(t => t.temp))), tmin: Math.round(minst(iGårT.map(t => t.temp))), timer: iGårT.map(t => ({ tid: t.tid, time: t.time, temp: t.temp })) } : null;
  const tre = iNå >= 3 ? timer[iNå - 3] : null;
  const endring = slot && tre && slot.trykk !== null && tre.trykk !== null ? slot.trykk - tre.trykk : null;
  const neste = timer.slice(Math.max(0, iNå)).find(t => (t.nedbør ?? 0) >= 0.1);
  const d0 = dager[0] || {};
  const uke = ukasVær(dager.map(d => ({ dato: d.dato, maks: d.tmaks, min: d.tmin, mm: d.nedbør, vind: d.vindMaks, sol: solTimer(perDato.get(d.dato)) })),
    Array.from({ length: 7 }, (_, i) => plussDager(iDag, i - 7)).map(dato => { const ht = perDato.get(dato) || []; return { dato, maks: maks(ht.map(t => t.temp)), min: minst(ht.map(t => t.temp)), mm: r1(sum(ht.map(t => t.nedbør))), vind: maks(ht.map(t => t.vind)), sol: solTimer(ht) } })
      .filter(d => d.maks !== null), { iDag });

  return {
    tz, oppdatert: varsel.oppdatert, hentet: nå,
    nå: n && { ...n, dag: slot ? slot.dag : true, sikt: slot ? slot.sikt : null, trykkTrend: endring === null ? null : endring > 1 ? 'stiger' : endring < -1 ? 'synker' : 'stabilt' },
    iDag: { dato: iDag, tmaks: d0.tmaks ?? null, tmin: d0.tmin ?? null, nedbør: d0.nedbør ?? 0, sjanse: d0.sjanse ?? null, opp: d0.opp ?? null, ned: d0.ned ?? null,
      soltilstand: d0.soltilstand ?? null, dagslengde: d0.dagslengde ?? null },
    iGår,
    nesteNedbør: neste ? { tid: neste.tid, mm: neste.nedbør } : null,
    timer: timer.slice(Math.max(0, iNå), Math.max(0, iNå) + 24).map(({ dato: _d, ...t }) => t),
    dager,
    måne: måne(nå, tz),
    uke,
    farevarsler: farevarsler || [],
    kreditering: fyll ? ['met', 'openmeteo'] : ['met'],
  };
}
/** Soltimer i et døgn (Open-Meteo sunshine_duration), eller null når tallet mangler. */
function solTimer(ht) {
  const s = (ht || []).map(t => t.sol).filter(v => v !== null && v !== undefined);
  return s.length >= 12 ? r1(sum(s) / 3600) : null;
}

// ── MET mot ECMWF ────────────────────────────────────────────────────────────
const våt = v => (v ?? 0) > 0.5;
/** ECMWF-timene samlet per lokal dato. I dag tas bare timene som ikke er over (som MET). */
function ecmwfDager(serie, { tz, nå }) {
  const per = new Map();
  for (const x of serie) {
    if (x.tid + H <= nå) continue;
    const l = lokal(x.tid, tz);
    if (!per.has(l.dato)) per.set(l.dato, []);
    per.get(l.dato).push({ ...x, time: l.time });
  }
  const ut = new Map();
  for (const [dato, l] of per) {
    if (l.length < 6) continue;
    const midt = l.find(x => x.time === 12) || l[Math.floor(l.length / 2)];
    ut.set(dato, { tmaks: r1(maks(l.map(x => x.temp))), tmin: r1(minst(l.map(x => x.temp))), nedbør: r1(sum(l.map(x => x.nedbør))), vind: r1(maks(l.map(x => x.vind))),
      symbol: wmoSymbol(midt.kode, true) });
  }
  return ut;
}

/** MET mot ECMWF for uka: dag for dag, de neste 24 timene, enighet og en kort forklaring av den største uenigheten. */
function ukeSammenligning({ varsel, ecmwf, tz = 'Europe/Oslo', nå = Date.now() }) {
  const met = V.dager(varsel, { tz, nå }).slice(0, 7);
  const kilder = [{ id: 'met', navn: 'MET', om: 'Locationforecast fra MET Norway' }, { id: 'ecmwf', navn: 'ECMWF', om: 'ECMWF IFS 0,25° via Open-Meteo' }];
  if (!ecmwf || !ecmwf.length) return { kilder, dager: [], timer: [], enighet: null, enighetTekst: '', snittAvvik: null, antallEnige: 0, glimt: '', feil: 'ECMWF (Open-Meteo) svarte ikke.', kreditering: ['met'] };
  const E = ecmwfDager(ecmwf, { tz, nå });
  const dager = met.filter(d => E.has(d.dato)).map(d => {
    const e = E.get(d.dato);
    const m = { tmaks: d.tmaks, tmin: d.tmin, nedbør: d.nedbør, vind: d.vind, symbol: d.symbol };
    const avvik = m.tmaks !== null && e.tmaks !== null ? m.tmaks - e.tmaks : null;
    return { dato: d.dato, met: m, ecmwf: e, avvik: avvik === null ? null : Math.round(avvik), avvikNøyaktig: r1(avvik), enige: avvik !== null && Math.abs(avvik) < 2 && våt(m.nedbør) === våt(e.nedbør) };
  });
  const metTid = new Map(V.timer(varsel, lokal(nå, tz).dato, { tz, nå }).concat(V.timer(varsel, plussDager(lokal(nå, tz).dato, 1), { tz, nå })).map(t => [Math.round(t.tid / H), t]));
  const timer = ecmwf.filter(x => x.tid + H > nå).slice(0, 24).map(x => ({ tid: x.tid, met: metTid.get(Math.round(x.tid / H))?.temp ?? null, ecmwf: r1(x.temp) }))
    .filter(x => x.met !== null);
  const avvik = dager.map(d => d.avvikNøyaktig).filter(v => v !== null).map(Math.abs);
  const snittAvvik = avvik.length ? r1(avvik.reduce((a, b) => a + b, 0) / avvik.length) : null;
  const enighet = snittAvvik === null ? null : snittAvvik < 1.5 ? 'god' : snittAvvik < 3 ? 'middels' : 'dårlig';
  const enighetTekst = enighet === 'god' ? 'MET og ECMWF er enige' : enighet === 'middels' ? `Litt uenige · ${komma(snittAvvik)}° i snitt` : enighet ? `Uenige · ${komma(snittAvvik)}° i snitt` : '';
  const antallEnige = dager.filter(d => d.enige).length;
  const iDag = lokal(nå, tz).dato;
  const navn = dato => (dato === iDag ? 'i dag' : dato === plussDager(iDag, 1) ? 'i morgen' : ukedag(dato));
  const verst = dager.filter(d => !d.enige).sort((a, b) => (Math.abs(b.avvikNøyaktig ?? 0) + Math.abs((b.met.nedbør ?? 0) - (b.ecmwf.nedbør ?? 0))) - (Math.abs(a.avvikNøyaktig ?? 0) + Math.abs((a.met.nedbør ?? 0) - (a.ecmwf.nedbør ?? 0))))[0];
  const venter = x => (våt(x.nedbør) ? `nedbør (${komma(x.nedbør)} mm) og ${Math.round(x.tmaks)}°` : `opphold og ${Math.round(x.tmaks)}°`);
  const glimt = !dager.length ? '' : antallEnige === dager.length
    ? `MET og ECMWF er enige hele uka. Snittavviket i makstemperatur er ${komma(snittAvvik ?? 0)}°, så du kan stole på varselet.`
    : `Størst uenighet er ${navn(verst.dato)}. MET venter ${venter(verst.met)}, ECMWF venter ${venter(verst.ecmwf)}.${våt(verst.met.nedbør) || våt(verst.ecmwf.nedbør) ? ' Ta med paraply for sikkerhets skyld.' : ''}`;
  return { kilder, dager, timer, enighet, enighetTekst, snittAvvik, antallEnige, glimt, oppdatert: nå, kreditering: ['met', 'openmeteo'] };
}

module.exports = { byggVærside, ukeSammenligning, slåSammen, ukasVær, wmoSymbol, solOppNed, måne, fyllHull, FIGURER, avrund };
