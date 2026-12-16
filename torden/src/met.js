// Skjold Torden · tolking av svarene fra MET Norway (api.met.no). Rene funksjoner, testet i test/met.test.js.
//   Locationforecast 2.0 (complete)  → tolkVarsel()
//   Nowcast 2.0 (complete)           → tolkNowcast()
//   Sunrise 3.0 (sun)                → tolkSol()
//   MetAlerts 2.0 (current.json)     → tolkFarevarsler()
//   Airqualityforecast 0.1           → tolkLuft()
// Data fra MET Norway, CC BY 4.0.
'use strict';

const tall = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const avrund = (v, d = 1) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/** Locationforecast complete → { oppdatert, høyde, lat, lon, tider: [...] }. Tidene er ms (UTC). */
function tolkVarsel(svar) {
  const props = (svar && svar.properties) || {};
  const koord = (svar && svar.geometry && svar.geometry.coordinates) || [];
  const tider = [];
  for (const ts of props.timeseries || []) {
    const d = ts.data || {}, i = (d.instant && d.instant.details) || {};
    const t = Date.parse(ts.time);
    if (!Number.isFinite(t)) continue;
    const blokk = (b, ekstra) => {
      if (!b) return null;
      const x = b.details || {};
      return { symbol: (b.summary && b.summary.symbol_code) || null, nedbør: tall(x.precipitation_amount), min: tall(x.precipitation_amount_min),
        maks: tall(x.precipitation_amount_max), sjanse: tall(x.probability_of_precipitation), ...ekstra(x) };
    };
    tider.push({
      tid: t,
      temp: tall(i.air_temperature), vind: tall(i.wind_speed), kast: tall(i.wind_speed_of_gust), retning: tall(i.wind_from_direction),
      fukt: tall(i.relative_humidity), trykk: tall(i.air_pressure_at_sea_level), sky: tall(i.cloud_area_fraction),
      tåke: tall(i.fog_area_fraction), duggpunkt: tall(i.dew_point_temperature), uv: tall(i.ultraviolet_index_clear_sky),
      t1: blokk(d.next_1_hours, x => ({ torden: tall(x.probability_of_thunder) })),
      t6: blokk(d.next_6_hours, x => ({ tmin: tall(x.air_temperature_min), tmaks: tall(x.air_temperature_max) })),
      t12: d.next_12_hours ? { symbol: (d.next_12_hours.summary && d.next_12_hours.summary.symbol_code) || null, sjanse: tall((d.next_12_hours.details || {}).probability_of_precipitation) } : null,
    });
  }
  tider.sort((a, b) => a.tid - b.tid);
  return { oppdatert: Date.parse((props.meta || {}).updated_at) || null, lon: tall(koord[0]), lat: tall(koord[1]), høyde: tall(koord[2]), tider };
}

/** Har varselet timeverdier (next_1_hours) ved dette punktet? */
const harTime = t => !!(t && t.t1);

// ── symbolene ────────────────────────────────────────────────────────────────
// MET-kodene (f.eks. «partlycloudy_night», «heavyrainshowersandthunder_day»). Teksten er vår egen.
const GRUNN = {
  clearsky: 'Klart', fair: 'Lettskyet', partlycloudy: 'Delvis skyet', cloudy: 'Skyet', fog: 'Tåke',
  lightrain: 'Litt regn', rain: 'Regn', heavyrain: 'Mye regn', lightrainshowers: 'Små regnbyger', rainshowers: 'Regnbyger', heavyrainshowers: 'Kraftige regnbyger',
  lightsleet: 'Litt sludd', sleet: 'Sludd', heavysleet: 'Mye sludd', lightsleetshowers: 'Små sluddbyger', sleetshowers: 'Sluddbyger', heavysleetshowers: 'Kraftige sluddbyger',
  lightsnow: 'Litt snø', snow: 'Snø', heavysnow: 'Mye snø', lightsnowshowers: 'Små snøbyger', snowshowers: 'Snøbyger', heavysnowshowers: 'Kraftige snøbyger',
};
/** Symbolkoden delt opp: { grunn, tid: 'day'|'night'|'polartwilight'|null, torden }. */
function delSymbol(kode) {
  const m = /^([a-z]+?)(andthunder)?(?:_(day|night|polartwilight))?$/.exec(String(kode || ''));
  if (!m) return { grunn: null, tid: null, torden: false };
  return { grunn: m[1], tid: m[3] || null, torden: !!m[2] };
}
function symbolTekst(kode) {
  const s = delSymbol(kode);
  if (!s.grunn) return '';
  const t = GRUNN[s.grunn] || s.grunn;
  return s.torden ? t + ' og torden' : t;
}
// Hvor mye et symbol «betyr», til å velge det viktigste symbolet i en periode.
function vekt(kode) {
  const s = delSymbol(kode);
  if (!s.grunn) return -1;
  const rekke = ['clearsky', 'fair', 'partlycloudy', 'cloudy', 'fog', 'lightrainshowers', 'lightsnowshowers', 'lightsleetshowers', 'lightrain', 'lightsnow', 'lightsleet',
    'rainshowers', 'snowshowers', 'sleetshowers', 'rain', 'snow', 'sleet', 'heavyrainshowers', 'heavysnowshowers', 'heavysleetshowers', 'heavyrain', 'heavysnow', 'heavysleet'];
  return rekke.indexOf(s.grunn) + (s.torden ? 30 : 0);
}
const nedbørType = kode => { const g = delSymbol(kode).grunn || ''; return /snow/.test(g) ? 'snø' : /sleet/.test(g) ? 'sludd' : /rain/.test(g) ? 'regn' : null };

// ── vind og «føles som» ──────────────────────────────────────────────────────
// Beaufort-skalaen med de norske navnene (m/s).
const VINDNAVN = [[0.3, 'Stille'], [1.6, 'Flau vind'], [3.4, 'Svak vind'], [5.5, 'Lett bris'], [8, 'Laber bris'], [10.8, 'Frisk bris'], [13.9, 'Liten kuling'],
  [17.2, 'Stiv kuling'], [20.8, 'Sterk kuling'], [24.5, 'Liten storm'], [28.5, 'Full storm'], [32.7, 'Sterk storm'], [Infinity, 'Orkan']];
const vindNavn = ms => (ms === null ? '' : VINDNAVN.find(([g]) => ms < g)[1]);
const RETNINGER = ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'];
const retningNavn = gr => (gr === null ? '' : RETNINGER[Math.round((((gr % 360) + 360) % 360) / 45) % 8]);

/** «Føles som»: vindavkjøling (JAG/TI) når det er kaldt og blåser. Ellers lufttemperaturen. */
function følesSom(temp, vind) {
  if (temp === null) return null;
  if (vind === null || temp > 10 || vind < 1.34) return Math.round(temp);
  const v = Math.pow(vind * 3.6, 0.16);
  return Math.round(13.12 + 0.6215 * temp - 11.37 * v + 0.3965 * temp * v);
}

// ── Nowcast: nedbør de neste 90 minuttene ───────────────────────────────────
/** Nowcast complete → { dekning: bool, punkter: [{ tid, mm (mm/t) }], tekst } */
function tolkNowcast(svar, nå = Date.now()) {
  const props = (svar && svar.properties) || {};
  const meta = props.meta || {};
  const punkter = (props.timeseries || []).map(ts => ({ tid: Date.parse(ts.time), mm: tall(((ts.data || {}).instant || {}).details && ts.data.instant.details.precipitation_rate) ?? 0 }))
    .filter(p => Number.isFinite(p.tid) && p.tid >= nå - 5 * 60e3 && p.tid <= nå + 95 * 60e3);
  const dekning = !/no coverage|ingen/i.test(String(meta.radar_coverage || 'ok'));
  return { dekning, punkter, tekst: dekning ? nowcastTekst(punkter, nå) : 'Ingen radardekning her. Se varselet time for time.' };
}
/** «Ingen nedbør de neste 90 minuttene» / «Regn om 25 minutter» / «Regn nå, opphold om 40 minutter». */
function nowcastTekst(punkter, nå) {
  const våt = p => p.mm >= 0.1;
  if (!punkter.length) return 'Ingen data for de neste 90 minuttene.';
  const min = p => Math.max(0, Math.round((p.tid - nå) / 60e3 / 5) * 5);
  const første = punkter.find(våt);
  if (!første) return 'Ingen nedbør de neste 90 minuttene.';
  if (min(første) <= 5) {
    const opphold = punkter.find(p => p.tid > første.tid && !våt(p));
    return opphold ? `Nedbør nå. Opphold om ${min(opphold)} minutter.` : 'Nedbør nå og de neste 90 minuttene.';
  }
  return `Nedbør om ${min(første)} minutter.`;
}

// ── Sunrise 3.0 ──────────────────────────────────────────────────────────────
function tolkSol(svar) {
  const p = (svar && svar.properties) || {};
  const t = k => (p[k] && p[k].time ? Date.parse(p[k].time) : null);
  const høyde = p.solarnoon && tall(p.solarnoon.disc_centre_elevation);
  const opp = t('sunrise'), ned = t('sunset');
  return { opp, ned, middag: t('solarnoon'), høydeMidt: høyde,
    tilstand: opp || ned ? 'vanlig' : høyde !== null && høyde > 0 ? 'midnattssol' : 'mørketid',
    lengdeMin: opp && ned && ned > opp ? Math.round((ned - opp) / 60e3) : null };
}

// ── MetAlerts 2.0 ────────────────────────────────────────────────────────────
const NIVÅ = { yellow: 'gult', orange: 'oransje', red: 'rødt' };
/** MET-tittelen er «Is, gult nivå, Deler av Østlandet, 2026-12-16T00:00:00+00:00, …». Nivået, området og tidene vises
 *  for seg, så tittelen blir bare «Is» (eller «Kuling, E3» for havområdene). */
function kortTittel(tittel, område) {
  const deler = String(tittel || '').split(/,\s*/).filter(d => d && !/\d{4}-\d{2}-\d{2}T|UTC|^(gult|oransje|rødt) nivå$/i.test(d) && d !== område);
  return deler.join(', ');
}
function tolkFarevarsler(svar) {
  return ((svar && svar.features) || []).map(f => {
    const p = f.properties || {};
    const farge = (/;\s*(yellow|orange|red)\s*;/i.exec(String(p.awareness_level || '')) || [])[1] || String(p.riskMatrixColor || '').toLowerCase();
    const når = (f.when && f.when.interval) || [];
    return { id: p.id || p.event || '', tittel: kortTittel(p.title, p.area) || p.eventAwarenessName || 'Farevarsel', hendelse: p.event || '', nivå: NIVÅ[farge] || 'gult',
      område: p.area || '', beskrivelse: p.description || '', råd: p.instruction || '', konsekvens: p.consequences || '',
      fra: Date.parse(når[0]) || null, til: Date.parse(når[1]) || null };
  }).sort((a, b) => ['rødt', 'oransje', 'gult'].indexOf(a.nivå) - ['rødt', 'oransje', 'gult'].indexOf(b.nivå));
}

// ── Luftkvalitet (airqualityforecast 0.1) ────────────────────────────────────
// MET-indeksen: under 2 lav, 2–3 moderat, 3–4 høy, 4 og over svært høy.
const luftNivå = aqi => (aqi === null ? null : aqi < 2 ? 'Lav' : aqi < 3 ? 'Moderat' : aqi < 4 ? 'Høy' : 'Svært høy');
function tolkLuft(svar, nå = Date.now()) {
  const tider = (((svar && svar.data) || {}).time || []).map(t => {
    const v = t.variables || {}, g = k => tall((v[k] || {}).value);
    return { fra: Date.parse(t.from), til: Date.parse(t.to), aqi: g('AQI'), pm25: g('pm25_concentration'), pm10: g('pm10_concentration'), no2: g('no2_concentration'), o3: g('o3_concentration') };
  }).filter(t => Number.isFinite(t.fra));
  const nåRad = tider.find(t => t.fra <= nå && nå < t.til) || tider[0] || null;
  const meta = (svar && svar.meta) || {};
  return { stasjon: (meta.location && meta.location.name) || (meta.superlocation && meta.superlocation.name) || '', nå: nåRad && { ...nåRad, nivå: luftNivå(nåRad.aqi) },
    neste: tider.filter(t => t.til > nå).slice(0, 24).map(t => ({ tid: t.fra, aqi: avrund(t.aqi, 2) })) };
}

/**
 * MET Subseasonal (21 dager og litt til): ett døgn per verdi, med median og usikkerhet fra ensemblet til ECMWF som MET
 * bearbeider. Dato er UTC-døgnet verdien gjelder for («time» er midnatt UTC).
 */
function tolkLangtid(svar) {
  const ts = (svar && svar.properties && svar.properties.timeseries) || [];
  const ut = [];
  for (const t of ts) {
    const d = t && t.data && t.data.next_24_hours && t.data.next_24_hours.details;
    if (!d || typeof t.time !== 'string') continue;
    const tmin = tall(d.air_temperature_min), tmaks = tall(d.air_temperature_max);
    if (tmin === null || tmaks === null) continue;
    ut.push({ dato: t.time.slice(0, 10), tmin, tmaks, nedbør: tall(d.precipitation_amount) ?? 0, sjanse: tall(d.probability_of_precipitation),
      frost: tall(d.probability_of_frost) });
  }
  return ut;
}

const uvNivå = uv => (uv === null ? null : uv < 0.5 ? 'Ingen' : uv < 3 ? 'Lav' : uv < 6 ? 'Moderat' : uv < 8 ? 'Høy' : uv < 11 ? 'Svært høy' : 'Ekstrem');

module.exports = { tolkVarsel, tolkNowcast, nowcastTekst, tolkSol, tolkFarevarsler, tolkLuft, tolkLangtid, harTime, delSymbol, symbolTekst, vekt, nedbørType,
  vindNavn, retningNavn, følesSom, luftNivå, kortTittel, uvNivå, avrund };
