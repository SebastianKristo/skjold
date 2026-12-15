// Skjold Torden · den falske datakilden: svarer som api.met.no, frost.met.no, Open-Meteo, Kartverket, Nominatim og
// NOAA, med fiktive tall regnet ut fra stedet og klokka. Brukes til tester, skjermbilder og demo (TORDEN_DATA=falsk),
// og når nettet ikke slipper til kildene. Ingen nettkall.
'use strict';
const { solhøyde } = require('./nordlys');

const H = 3600e3, D = 864e5;
const frø = (lat, lon) => { const x = Math.sin(lat * 12.9898 + lon * 78.233) * 43758.5453; return x - Math.floor(x) };
const støy = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) - 0.5 };
const r1 = v => Math.round(v * 10) / 10;

/** Været i et punkt ved tid t: { temp, ned (mm/t), sky, vind, kast, retning, fukt, trykk }. */
function vær(lat, lon, t) {
  const s = frø(lat, lon);
  const dag = new Date(t), doy = (Date.UTC(dag.getUTCFullYear(), dag.getUTCMonth(), dag.getUTCDate()) - Date.UTC(dag.getUTCFullYear(), 0, 0)) / D;
  const sesong = -Math.cos(2 * Math.PI * (doy - 15) / 365);
  const time = ((t / H) + lon / 15) % 24;
  const bølge = Math.sin(2 * Math.PI * t / (4.5 * D) + s * 6);
  const temp = 7 - 0.42 * (Math.abs(lat) - 50) + 8.5 * sesong + 2.4 * Math.sin(2 * Math.PI * (time - 9) / 24) + 3.6 * bølge + 1.2 * støy(Math.floor(t / (6 * H)), s);
  const p = Math.sin(2 * Math.PI * t / (3.1 * D) + s * 9) + 0.25 * Math.sin(2 * Math.PI * t / (0.7 * D) + s);
  const ned = p > 0.55 ? Math.max(0, (p - 0.55) * 3.2 * (0.6 + 0.4 * Math.sin(t / (5 * H)))) : 0;
  const sky = Math.max(0, Math.min(100, 45 + 55 * p + 10 * støy(Math.floor(t / H), s)));
  const vind = Math.max(0.2, 3.2 + 2.8 * (1 + Math.sin(2 * Math.PI * t / (2.3 * D) + s * 4)) + 0.6 * støy(Math.floor(t / H), s + 1));
  return { temp, ned, sky, vind, kast: vind * 1.7 + 1, retning: ((90 + 130 * Math.sin(t / (3 * D) + s * 5)) % 360 + 360) % 360,
    fukt: Math.max(35, Math.min(99, 70 + 25 * p)), trykk: 1012 - 14 * bølge };
}

/** Symbolkoden ut fra været. */
function symbol(v, t, lat, lon, timer = 1) {
  const sh = solhøyde(t + (timer / 2) * H, lat, lon);
  const tid = sh > 0 ? '_day' : sh > -6 && Math.abs(lat) > 60 ? '_polartwilight' : '_night';
  const n = v.ned * timer;
  const per = timer === 6 ? 6 : 1;
  if (n >= 0.1 * per) {
    const type = v.temp < 0.5 ? 'snow' : v.temp < 2 ? 'sleet' : 'rain';
    const styrke = n / per < 0.5 ? 'light' : n / per > 2.5 ? 'heavy' : '';
    const byger = v.sky < 75;
    const torden = type === 'rain' && n / per > 2.5 && v.temp > 12 ? 'andthunder' : '';
    return styrke + type + (byger ? 'showers' : '') + torden + (byger ? tid : '');
  }
  if (v.sky > 85) return 'cloudy';
  if (v.sky < 15) return 'clearsky' + tid;
  if (v.sky < 40) return 'fair' + tid;
  return 'partlycloudy' + tid;
}

// ── MET Locationforecast complete ────────────────────────────────────────────
function locationforecast(lat, lon, nå) {
  const start = Math.floor(nå / H) * H;
  const ts = [];
  const steg = [];
  for (let t = start; t < start + 60 * H; t += H) steg.push([t, true]);
  for (let t = Math.ceil((start + 60 * H) / (6 * H)) * 6 * H; t < start + 9.5 * D; t += 6 * H) steg.push([t, false]);
  const blokk = (t, timer) => {
    let sum = 0, tmin = Infinity, tmaks = -Infinity, sjanse = 0;
    for (let k = 0; k < timer; k++) { const v = vær(lat, lon, t + k * H); sum += v.ned; tmin = Math.min(tmin, v.temp); tmaks = Math.max(tmaks, v.temp); sjanse = Math.max(sjanse, v.ned > 0 ? 40 + Math.min(55, v.ned * 30) : v.sky > 80 ? 15 : 3) }
    const midt = vær(lat, lon, t + (timer / 2) * H);
    return { summary: { symbol_code: symbol({ ...midt, ned: sum / timer }, t, lat, lon, timer) },
      details: { precipitation_amount: r1(sum), precipitation_amount_min: r1(sum * 0.55), precipitation_amount_max: r1(sum * 1.7 + (sum > 0 ? 0.2 : 0)),
        probability_of_precipitation: Math.round(sjanse), air_temperature_min: r1(tmin), air_temperature_max: r1(tmaks) } };
  };
  for (const [t, time] of steg) {
    const v = vær(lat, lon, t);
    const sh = solhøyde(t, lat, lon);
    const data = { instant: { details: { air_pressure_at_sea_level: r1(v.trykk), air_temperature: r1(v.temp), cloud_area_fraction: r1(v.sky), dew_point_temperature: r1(v.temp - 3),
      fog_area_fraction: 0, relative_humidity: r1(v.fukt), ultraviolet_index_clear_sky: r1(Math.max(0, sh) / 9), wind_from_direction: r1(v.retning), wind_speed: r1(v.vind), wind_speed_of_gust: r1(v.kast) } } };
    if (time) {
      const b = blokk(t, 1);
      data.next_1_hours = { summary: b.summary, details: { precipitation_amount: b.details.precipitation_amount, precipitation_amount_min: b.details.precipitation_amount_min,
        precipitation_amount_max: b.details.precipitation_amount_max, probability_of_precipitation: b.details.probability_of_precipitation, probability_of_thunder: 0 } };
    }
    const b6 = blokk(t, 6);
    data.next_6_hours = b6;
    data.next_12_hours = { summary: blokk(t, 12).summary, details: { probability_of_precipitation: blokk(t, 12).details.probability_of_precipitation } };
    ts.push({ time: new Date(t).toISOString().replace('.000', ''), data });
  }
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat, Math.round(40 + frø(lat, lon) * 300)] },
    properties: { meta: { updated_at: new Date(start - 25 * 60e3).toISOString().replace('.000', ''), units: {} }, timeseries: ts } };
}

function nowcast(lat, lon, nå) {
  const start = Math.floor(nå / 300e3) * 300e3;
  const ts = [];
  for (let t = start - 300e3; t <= start + 90 * 60e3; t += 300e3) {
    const m = (t - start) / 60e3;
    const byge = m >= 30 && m <= 65 ? 0.4 + 1.2 * Math.sin(Math.PI * (m - 30) / 35) : 0;
    ts.push({ time: new Date(t).toISOString().replace('.000', ''), data: { instant: { details: { precipitation_rate: r1(vær(lat, lon, t).ned + byge), air_temperature: r1(vær(lat, lon, t).temp) } } } });
  }
  return { type: 'Feature', properties: { meta: { radar_coverage: 'ok' }, timeseries: ts } };
}

function sunrise(lat, lon, dato, offset) {
  const o = /([+-])(\d\d):(\d\d)/.exec(offset || '+00:00');
  const offMs = (o[1] === '-' ? -1 : 1) * (+o[2] * 60 + +o[3]) * 60e3;
  const midnatt = Date.parse(dato + 'T00:00:00Z') - offMs;
  let opp = null, ned = null, middag = midnatt, maks = -99;
  let forrige = solhøyde(midnatt, lat, lon);
  for (let m = 1; m <= 1440; m++) {
    const t = midnatt + m * 60e3, h = solhøyde(t, lat, lon);
    if (forrige < -0.833 && h >= -0.833 && !opp) opp = t;
    if (forrige >= -0.833 && h < -0.833) ned = t;
    if (h > maks) { maks = h; middag = t }
    forrige = h;
  }
  const iso = t => { const l = new Date(t + offMs).toISOString().slice(0, 16); return l + offset };
  return { type: 'Feature', properties: { body: 'Sun', sunrise: opp ? { time: iso(opp), azimuth: 140 } : { time: null }, sunset: ned ? { time: iso(ned), azimuth: 220 } : { time: null },
    solarnoon: { time: iso(middag), disc_centre_elevation: r1(maks), visible: maks > 0 } } };
}

function metalerts(lat, lon, nå) {
  if (lat < 58 || lat > 71.5 || lon < 4 || lon > 31.5) return { type: 'FeatureCollection', features: [] };
  const fra = new Date(Math.floor(nå / H) * H - 3 * H).toISOString(), til = new Date(Math.floor(nå / H) * H + 30 * H).toISOString();
  return { type: 'FeatureCollection', features: [{ type: 'Feature', when: { interval: [fra, til] }, properties: {
    id: 'falsk-1', event: 'icing', title: 'Is og glatte veier, gult nivå', awareness_level: '2; yellow; Moderate', area: 'Østlandet og Trøndelag',
    description: 'Underkjølt regn og rim gir glatte veier og fortau. (Fiktivt farevarsel fra testdataene.)', instruction: 'Bruk brodder og kjør etter forholdene.',
    consequences: 'Fare for fall og trafikkuhell.' } }] };
}

function luft(lat, lon, nå) {
  const start = Math.floor(nå / H) * H;
  const time = [];
  for (let t = start - H; t < start + 48 * H; t += H) {
    const aqi = 1.3 + 0.9 * Math.max(0, Math.sin(2 * Math.PI * ((t / H) % 24 - 6) / 24)) + 0.4 * frø(lat, lon);
    time.push({ from: new Date(t).toISOString(), to: new Date(t + H).toISOString(), variables: { AQI: { value: r1(aqi) * 1 }, pm25_concentration: { value: r1(aqi * 4), units: 'µg/m3' },
      pm10_concentration: { value: r1(aqi * 7), units: 'µg/m3' }, no2_concentration: { value: r1(aqi * 9), units: 'µg/m3' }, o3_concentration: { value: r1(40 - aqi * 5), units: 'µg/m3' } } });
  }
  return { meta: { location: { name: 'Nærmeste grunnkrets (fiktiv)' } }, data: { time } };
}

// ── Frost ────────────────────────────────────────────────────────────────────
const STASJONER = [['SN18700', 'OSLO - BLINDERN', 59.9423, 10.72, 94], ['SN50540', 'BERGEN - FLORIDA', 60.383, 5.3327, 12], ['SN68860', 'TRONDHEIM - VOLL', 63.4107, 10.4538, 127],
  ['SN90450', 'TROMSØ', 69.6537, 18.9368, 100], ['SN44560', 'SOLA', 58.8843, 5.6372, 7], ['SN12680', 'LILLEHAMMER - SÆTHERENGEN', 61.0917, 10.4762, 240]];
const avstand = (a, b, c, d) => { const R = 6371, r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)) };
function frostKilder(lat, lon) {
  const s = STASJONER.map(x => ({ x, km: avstand(lat, lon, x[2], x[3]) })).sort((a, b) => a.km - b.km)[0];
  return { data: [{ '@type': 'SensorSystem', id: s.x[0], name: s.x[1], shortName: s.x[1].split(' - ').pop().replace(/^\w/, c => c).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()),
    geometry: { '@type': 'Point', coordinates: [s.x[3], s.x[2]] }, masl: s.x[4], distance: Math.round(s.km * 10) / 10 }] };
}
function frostObs(kilde, fra, til) {
  const st = STASJONER.find(x => x[0] === kilde) || STASJONER[0];
  const data = [];
  for (let t = Date.parse(fra); t < Date.parse(til); t += H) {
    const v = vær(st[2], st[3], t);
    data.push({ sourceId: kilde + ':0', referenceTime: new Date(t).toISOString().replace('.000', ''), observations: [
      { elementId: 'air_temperature', value: r1(v.temp + 0.8 * støy(t / H, 3)), unit: 'degC' },
      { elementId: 'sum(precipitation_amount PT1H)', value: r1(v.ned), unit: 'mm' },
      { elementId: 'wind_speed', value: r1(v.vind * 0.9), unit: 'm/s' }] });
  }
  return { data };
}

// ── Open-Meteo ───────────────────────────────────────────────────────────────
const MODELL_AVVIK = { ecmwf_ifs025: { t: 0.6, n: 1.15, v: 0.3, fase: 2 * H }, icon_seamless: { t: -0.5, n: 0.8, v: -0.4, fase: -H }, gfs_seamless: { t: 1.1, n: 1.4, v: 1.3, fase: 4 * H } };
function openMeteoModeller(lat, lon, nå, modeller) {
  const start = Math.floor(nå / H) * H - H;
  const time = [], hourly = { time };
  for (let t = start; t < start + 96 * H; t += H) time.push(t / 1000);
  for (const m of modeller) {
    const a = MODELL_AVVIK[m] || { t: 0, n: 1, v: 0, fase: 0 };
    const voks = t => 1 + (t - nå) / (2 * D);
    hourly[`temperature_2m_${m}`] = time.map(s => r1(vær(lat, lon, s * 1000 + a.fase).temp + a.t * voks(s * 1000)));
    hourly[`precipitation_${m}`] = time.map(s => r1(vær(lat, lon, s * 1000 + a.fase).ned * a.n));
    hourly[`wind_speed_10m_${m}`] = time.map(s => r1(Math.max(0, vær(lat, lon, s * 1000).vind + a.v * voks(s * 1000))));
    hourly[`wind_gusts_10m_${m}`] = time.map(s => r1(Math.max(0, vær(lat, lon, s * 1000).kast + a.v * 1.5)));
    hourly[`wind_direction_10m_${m}`] = time.map(s => Math.round(vær(lat, lon, s * 1000).retning));
  }
  return { latitude: lat, longitude: lon, timezone: 'GMT', utc_offset_seconds: 0, hourly };
}
/** Værsiden: time for time med feltene i hourly=, past_days bakover og forecast_days framover. Én modell gir felt uten endelse. */
function openMeteoTimer(lat, lon, nå, u) {
  const q = k => u.searchParams.get(k);
  const felt = String(q('hourly') || '').split(',').filter(Boolean);
  const modell = String(q('models') || '').split(',').filter(Boolean)[0] || null;
  const a = (modell && MODELL_AVVIK[modell]) || { t: 0, n: 1, v: 0, fase: 0 };
  const dag0 = Math.floor(nå / D) * D;
  const start = dag0 - Number(q('past_days') || 0) * D, slutt = dag0 + Number(q('forecast_days') || 7) * D;
  const time = [], hourly = { time };
  for (let t = start; t < slutt; t += H) time.push(t / 1000);
  const v = s => vær(lat, lon, s * 1000 + a.fase);
  const kode = x => (x.ned >= 0.1 ? (x.temp < 0.5 ? (x.ned > 1.5 ? 75 : 71) : x.ned > 2.5 ? 65 : x.ned > 0.5 ? 63 : 61) : x.sky > 85 ? 3 : x.sky > 40 ? 2 : x.sky > 15 ? 1 : 0);
  const verdi = {
    temperature_2m: s => r1(v(s).temp + a.t), apparent_temperature: s => r1(v(s).temp + a.t - v(s).vind * 0.6), precipitation: s => r1(v(s).ned * a.n),
    precipitation_probability: s => Math.round(v(s).ned > 0 ? 40 + Math.min(55, v(s).ned * 30) : v(s).sky > 80 ? 15 : 3), weather_code: s => kode(v(s)),
    wind_speed_10m: s => r1(Math.max(0, v(s).vind + a.v)), wind_gusts_10m: s => r1(Math.max(0, v(s).kast + a.v * 1.5)), wind_direction_10m: s => Math.round(v(s).retning),
    relative_humidity_2m: s => Math.round(v(s).fukt), pressure_msl: s => r1(v(s).trykk), visibility: s => Math.round(v(s).ned > 1 ? 6000 : v(s).fukt > 92 ? 9000 : 35000),
    uv_index: s => r1(Math.max(0, solhøyde(s * 1000, lat, lon)) / 9), sunshine_duration: s => (solhøyde(s * 1000 + 1800e3, lat, lon) > 0 ? Math.round(3600 * (1 - v(s).sky / 100)) : 0),
  };
  for (const f of felt) if (verdi[f]) hourly[f] = time.map(verdi[f]);
  return { latitude: lat, longitude: lon, timezone: 'GMT', utc_offset_seconds: 0, hourly };
}
/** MET Subseasonal: 27 døgn fra i morgen (midnatt UTC), med min, maks, nedbør og sjanser. */
function subseasonal(lat, lon, nå) {
  const start = Math.floor(nå / D) * D + D;
  const timeseries = [];
  for (let i = 0; i < 27; i++) {
    const t0 = start + i * D, temp = [], ned = [];
    for (let h = 0; h < 24; h += 3) { const v = vær(lat, lon, t0 + h * H); temp.push(v.temp); ned.push(Math.max(0, v.ned)) }
    const sum = ned.reduce((a, b) => a + b, 0);
    timeseries.push({ time: new Date(t0).toISOString().replace('.000', ''), data: { next_24_hours: { details: {
      air_temperature_min: r1(Math.min(...temp)), air_temperature_max: r1(Math.max(...temp)), precipitation_amount: r1(sum * 3),
      probability_of_precipitation: sum > 0.2 ? 70 : 20, probability_of_frost: Math.min(...temp) < 0 ? 80 : 10 } } } });
  }
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { meta: { updated_at: new Date(nå).toISOString() }, timeseries } };
}

function openMeteoEnsemble(lat, lon, nå) {
  const start = Math.floor(nå / D) * D;
  const time = [], hourly = { time };
  for (let t = start; t < start + 35 * D; t += H) time.push(t / 1000);
  for (let m = 0; m <= 30; m++) {
    const navn = m === 0 ? '' : '_member' + String(m).padStart(2, '0');
    hourly['temperature_2m' + navn] = time.map(s => { const t = s * 1000, sp = 0.6 + (t - nå) / (3 * D); return r1(vær(lat, lon, t).temp + sp * støy(m, Math.floor(t / D))) });
    hourly['precipitation' + navn] = time.map(s => { const t = s * 1000; return r1(Math.max(0, vær(lat, lon, t + støy(m, 7) * 2 * D).ned)) });
  }
  return { latitude: lat, longitude: lon, hourly };
}
function openMeteoPunkter(lats, lons, nå) {
  return lats.map((la, i) => {
    const lo = lons[i];
    const v = vær(la, lo, nå);
    const f = frø(Math.round(la * 4), Math.round(lo * 4));
    return { latitude: la, longitude: lo, current: { time: Math.floor(nå / 900e3) * 900, temperature_2m: r1(v.temp - 0.004 * 300 * f + 1.5 * Math.sin(lo * 2.3) - (la - lats[0]) * 0.6),
      precipitation: r1(Math.max(0, v.ned * (0.5 + f))), wind_speed_10m: r1(2 + 6 * f + 2 * Math.abs(Math.sin(la * 1.7))), wind_direction_10m: Math.round((200 + 120 * Math.sin(lo)) % 360), cloud_cover: Math.round(Math.min(100, 30 + 70 * f)) } };
  });
}

// ── Kartverket, Nominatim og NOAA ────────────────────────────────────────────
const NORSKE = [['Oslo', 'By', 'Oslo', 'Oslo', 59.9133, 10.7389, 12], ['Blindern', 'Bydel', 'Oslo', 'Oslo', 59.9399, 10.7232, 94], ['Holmenkollen', 'Bydel', 'Oslo', 'Oslo', 59.9637, 10.6676, 330],
  ['Bergen', 'By', 'Bergen', 'Vestland', 60.3913, 5.3221, 10], ['Trondheim', 'By', 'Trondheim', 'Trøndelag', 63.4305, 10.3951, 15], ['Tromsø', 'By', 'Tromsø', 'Troms', 69.6496, 18.956, 20],
  ['Bodø', 'By', 'Bodø', 'Nordland', 67.2804, 14.4049, 8], ['Stavanger', 'By', 'Stavanger', 'Rogaland', 58.97, 5.7331, 12], ['Kristiansand', 'By', 'Kristiansand', 'Agder', 58.1467, 7.9956, 10],
  ['Lillehammer', 'By', 'Lillehammer', 'Innlandet', 61.1153, 10.4662, 190], ['Geilo', 'Tettsted', 'Hol', 'Buskerud', 60.5341, 8.2063, 800], ['Finse', 'Tettsted', 'Ulvik', 'Vestland', 60.6017, 7.5036, 1222],
  ['Hammerfest', 'By', 'Hammerfest', 'Finnmark', 70.6634, 23.6821, 20], ['Kirkenes', 'Tettsted', 'Sør-Varanger', 'Finnmark', 69.7271, 30.0451, 15], ['Galdhøpiggen', 'Fjell', 'Lom', 'Innlandet', 61.6363, 8.3125, 2469],
  ['Lillesand', 'By', 'Lillesand', 'Agder', 58.2489, 8.3779, 10], ['Ålesund', 'By', 'Ålesund', 'Møre og Romsdal', 62.4722, 6.1495, 15]];
const knv = x => ({ skrivemåte: x[0], navneobjekttype: x[1], stedsnummer: Math.round(frø(x[4], x[5]) * 1e6), kommuner: [{ kommunenavn: x[2] }], fylker: [{ fylkesnavn: x[3] }],
  representasjonspunkt: { 'øst': x[5], nord: x[4], koordsys: 4258 } });
const UTLAND = [['Paris', 'Île-de-France', 'Frankrike', 'fr', 48.8589, 2.32], ['København', 'Region Hovedstaden', 'Danmark', 'dk', 55.6867, 12.5701], ['Stockholm', 'Stockholms län', 'Sverige', 'se', 59.3251, 18.0711],
  ['Los Angeles', 'California', 'USA', 'us', 34.0537, -118.2428], ['Berlin', 'Berlin', 'Tyskland', 'de', 52.517, 13.3889], ['London', 'England', 'Storbritannia', 'gb', 51.5073, -0.1276],
  ['Reykjavík', 'Höfuðborgarsvæðið', 'Island', 'is', 64.1466, -21.9426], ['Tokyo', 'Tokyo', 'Japan', 'jp', 35.6769, 139.7639]];
const TZ = { fr: 'Europe/Paris', dk: 'Europe/Copenhagen', se: 'Europe/Stockholm', us: 'America/Los_Angeles', de: 'Europe/Berlin', gb: 'Europe/London', is: 'Atlantic/Reykjavik', jp: 'Asia/Tokyo' };
const finn = (liste, q) => { const s = q.replace(/\*$/, '').toLowerCase(); return liste.filter(x => x[0].toLowerCase().startsWith(s) || x[0].toLowerCase().includes(s)) };

function noaaKp(nå) {
  const start = Math.floor(nå / (3 * H)) * 3 * H - 2 * D;
  const rader = [['time_tag', 'kp', 'observed', 'noaa_scale']];
  for (let t = start; t < start + 5 * D; t += 3 * H) rader.push([new Date(t).toISOString().slice(0, 19).replace('T', ' '), (2.7 + 2 * Math.sin(t / (1.3 * D))).toFixed(2), t < nå ? 'observed' : 'predicted', null]);
  return rader;
}

/**
 * Lager den falske fetch-funksjonen. nå: klokka (standard Date.now). Svarene har Expires om ti minutter og
 * Last-Modified, og svarer 304 på If-Modified-Since, slik at cachen kan testes.
 */
function lagFalskFetch({ nå = Date.now, forsinkelseMs = 0, logg = null } = {}) {
  return async function falskFetch(adresse, valg = {}) {
    const u = new URL(String(adresse));
    const q = k => u.searchParams.get(k);
    const t = nå();
    if (logg) logg.push({ url: u.href, hoder: (valg && valg.headers) || {} });
    if (forsinkelseMs) await new Promise(r => setTimeout(r, forsinkelseMs));
    const sist = Math.floor(t / 600e3) * 600e3;
    const hoder = { 'content-type': 'application/json', expires: new Date(sist + 600e3 + 30e3).toUTCString(), 'last-modified': new Date(sist).toUTCString() };
    const ims = valg.headers && (valg.headers['If-Modified-Since'] || valg.headers['if-modified-since']);
    if (ims && Date.parse(ims) >= sist) return new Response(null, { status: 304, headers: hoder });
    const svar = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: hoder });
    const lat = Number(q('lat') ?? q('latitude')), lon = Number(q('lon') ?? q('longitude'));
    const sti = u.hostname + u.pathname;

    if (sti.includes('locationforecast/2.0')) return svar(locationforecast(lat, lon, t));
    if (sti.includes('nowcast/2.0')) return svar(nowcast(lat, lon, t));
    if (sti.includes('sunrise/3.0')) return svar(sunrise(lat, lon, q('date'), q('offset')));
    if (sti.includes('metalerts')) return svar(metalerts(lat, lon, t));
    if (sti.includes('subseasonal/1.0')) return svar(subseasonal(lat, lon, t));
    if (sti.includes('airqualityforecast')) return lat > 57.5 && lat < 71.5 && lon > 4 && lon < 31.5 ? svar(luft(lat, lon, t)) : svar({ error: 'Utenfor Norge' }, 422);
    if (u.hostname === 'frost.met.no') {
      if (!/^Basic /.test(String((valg.headers || {}).Authorization || ''))) return svar({ error: { message: 'Mangler klient-ID' } }, 401);
      if (u.pathname.includes('/sources/')) { const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(q('geometry') || ''); return svar(frostKilder(+m[2], +m[1])) }
      if (u.pathname.includes('/observations/')) { const [fra, til] = q('referencetime').split('/'); return svar(frostObs(q('sources'), fra, til)) }
    }
    if (u.hostname === 'ensemble-api.open-meteo.com') return svar(openMeteoEnsemble(lat, lon, t));
    if (u.hostname === 'api.open-meteo.com' && q('daily')) return svar(require('./vaerappen').falskOpenMeteo(u, t));
    if (u.hostname === 'geocoding-api.open-meteo.com') {
      return svar({ results: finn(UTLAND, q('name') || '').map(x => ({ name: x[0], admin1: x[1], country: x[2], country_code: x[3].toUpperCase(), latitude: x[4], longitude: x[5] })) });
    }
    if (u.hostname === 'api.open-meteo.com') {
      if (q('current')) {
        const lats = q('latitude').split(',').map(Number), lons = q('longitude').split(',').map(Number);
        if (q('timezone') === 'auto') { const x = UTLAND.find(x => Math.abs(x[4] - lats[0]) < 0.2 && Math.abs(x[5] - lons[0]) < 0.2); return svar({ timezone: x ? TZ[x[3]] : 'Europe/Oslo', current: openMeteoPunkter(lats, lons, t)[0].current }) }
        const p = openMeteoPunkter(lats, lons, t);
        return svar(p.length === 1 ? p[0] : p);
      }
      if (/weather_code|apparent_temperature/.test(String(q('hourly')))) return svar(openMeteoTimer(lat, lon, t, u));
      return svar(openMeteoModeller(lat, lon, t, String(q('models') || '').split(',').filter(Boolean)));
    }
    if (u.hostname === 'api.kartverket.no') {
      if (u.pathname.endsWith('/navn')) return svar({ metadata: {}, navn: finn(NORSKE, q('sok') || '').slice(0, 10).map(knv) });
      if (u.pathname.endsWith('/punkt')) {
        const la = Number(q('nord')), lo = Number(q('ost'));
        const n = NORSKE.map(x => ({ x, m: avstand(la, lo, x[4], x[5]) * 1000 })).filter(y => y.m <= Number(q('radius') || 500)).sort((a, b) => a.m - b.m);
        return svar({ navn: n.map(({ x, m }) => ({ ...knv(x), stedsnavn: [{ skrivemåte: x[0] }], skrivemåte: undefined, meterFraPunkt: Math.round(m) })) });
      }
    }
    if (u.hostname === 'ws.geonorge.no') {
      const la = Number(q('nord')), lo = Number(q('ost'));
      const n = NORSKE.find(x => Math.abs(x[4] - la) < 0.01 && Math.abs(x[5] - lo) < 0.01);
      return svar({ koordsys: 4258, punkter: [{ x: lo, y: la, z: n ? n[6] : Math.round(30 + frø(la, lo) * 400), terreng: 'Terreng' }] });
    }
    if (u.hostname === 'nominatim.openstreetmap.org') {
      return svar(finn(UTLAND, q('q') || '').map(x => ({ lat: String(x[4]), lon: String(x[5]), name: x[0], display_name: `${x[0]}, ${x[1]}, ${x[2]}`, type: 'city',
        address: { city: x[0], state: x[1], country: x[2], country_code: x[3] } })));
    }
    if (u.hostname === 'services.swpc.noaa.gov') return svar(noaaKp(t));
    return svar({ feil: 'Ukjent adresse i den falske datakilden: ' + u.href }, 404);
  };
}

module.exports = { lagFalskFetch, vær, symbol };
