// Skjold Torden · værappen i Apple-appen (samme værside som Skjoldlab). Rutene og JSON-formen er de samme som i
// Skjoldlab (lab/server/vaer/full.js, here.js, layout.js, week-summary.js og week-glimt.js, kopiert fra commit e3b6b1c4),
// men kildene er Tordens egne: MET Norway (Locationforecast «complete», med Tordens User-Agent) og Open-Meteo
// (timene MET ikke har, i går, sikt, UV, ECMWF til «MET mot ECMWF», ukene og skiføret). Alt hentes gjennom henteren
// (src/hent.js), så cache, If-Modified-Since og fire desimaler gjelder her også.
//
//   GET  /api/weather/full?place=<id>|lat=&lon=&name=[&source=met|open-meteo]   værsiden (nå, timer, dager, måne, compare, ski)
//   GET  /api/weather/compare?place=<id>|lat=&lon=                                MET mot ECMWF (eldre form)
//   GET  /api/weather/places[?q=]                                                 brukerens steder (Mine steder), eller stedssøk
//   GET  /api/weather/search?q=                                                   stedssøk (eldre form)
//   POST /api/weather/places {name, region, lat, lon}                             legger til (høyst 20) → listen
//   DELETE /api/weather/places/:id · PUT /api/weather/places/order {ids}          → listen
//   GET  /api/weather/here?lat=&lon=[&selLat=&selLon=]                            Min posisjon
//   GET|PUT /api/weather/layout {order, hidden, ski, glimt}                       Rediger Vær
//   GET  /api/weather/ski                                                         skiføret i Nordmarka
//   GET|PUT /api/weather/week-summary?place=|lat=&lon=&char=                      Glimt · ukas vær (lokal tekst, ingen KI)
//   GET|PUT /api/me/layout                                                        små valg i appen (vs_cmp_layout, vaer_glimt_p)
//
// Stedene er de samme som «Mine steder» (tabellen steder). Har brukeren ingen, vises Oslo, Bergen, Trondheim og Tromsø,
// og de lagres som vanlige steder første gang listen endres.
'use strict';
const { rund4 } = require('./hent');
const { stedId } = require('./steder');

const MET = 'https://api.met.no/weatherapi';
const OM = 'https://api.open-meteo.com/v1';
const OM_GEO = 'https://geocoding-api.open-meteo.com/v1';
const OM_VALG = { kilde: 'Open-Meteo', standardMs: 30 * 60e3 };

const PLACES = {
  oslo: { id: 'oslo', name: 'Oslo', lat: 59.9139, lon: 10.7522 },
  bergen: { id: 'bergen', name: 'Bergen', lat: 60.3913, lon: 5.3221 },
  trondheim: { id: 'trondheim', name: 'Trondheim', lat: 63.4305, lon: 10.3951 },
  tromso: { id: 'tromso', name: 'Tromsø', lat: 69.6492, lon: 18.9553 },
};
const REGION = { oslo: 'Oslo', bergen: 'Vestland', trondheim: 'Trøndelag', tromso: 'Troms' };
const DEFAULT_PLACES = Object.values(PLACES).map(x => ({ ...x, region: REGION[x.id] }));

// WMO-værkoder → norsk tekst. Duskregn heter duskregn her.
const WMO = {
  0: 'Klart', 1: 'Stort sett klart', 2: 'Delvis skyet', 3: 'Skyet', 45: 'Tåke', 48: 'Rimtåke',
  51: 'Lett duskregn', 53: 'Duskregn', 55: 'Kraftig duskregn', 56: 'Underkjølt duskregn', 57: 'Kraftig underkjølt duskregn',
  61: 'Lett regn', 63: 'Regn', 65: 'Kraftig regn', 66: 'Underkjølt regn', 67: 'Kraftig underkjølt regn',
  71: 'Lett snø', 73: 'Snø', 75: 'Kraftig snø', 77: 'Snøkorn', 80: 'Lette regnbyger', 81: 'Regnbyger', 82: 'Kraftige regnbyger',
  85: 'Snøbyger', 86: 'Kraftige snøbyger', 95: 'Tordenvær', 96: 'Tordenvær med hagl', 99: 'Kraftig tordenvær med hagl',
};
const wmoText = c => WMO[c] ?? 'Ukjent';

function weatherKindOf(code, isDay) {
  if (!isDay) return 'night';
  if ([45, 48].includes(code)) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (code >= 2) return 'cloudy';
  return 'clear';
}

// Månefase: 0 = nymåne, 0,5 = fullmåne. Synodisk måned fra kjent nymåne 6. januar 2000 18:14 UTC.
const SYNODIC = 29.530588853;
const NEW_REF = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
function moonOf(date = new Date()) {
  const days = date.getTime() / 86400000 - NEW_REF;
  const phase = ((days / SYNODIC) % 1 + 1) % 1;
  const illum = Math.round((1 - Math.cos(2 * Math.PI * phase)) / 2 * 100);
  const name = phase < 0.03 || phase > 0.97 ? 'Nymåne' : phase < 0.22 ? 'Voksende månesigd' : phase < 0.28 ? 'Første kvarter'
    : phase < 0.47 ? 'Voksende måne' : phase < 0.53 ? 'Fullmåne' : phase < 0.72 ? 'Minkende måne' : phase < 0.78 ? 'Siste kvarter' : 'Minkende månesigd';
  const at = target => new Date(date.getTime() + (((target - phase) % 1 + 1) % 1 || 1) * SYNODIC * 86400000).toISOString().slice(0, 10);
  return { phase: Math.round(phase * 1000) / 1000, illum, name, nextFull: at(0.5), nextNew: at(0) };
}

const osloFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const osloParts = d => Object.fromEntries(osloFmt.formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
const timeStr = p => `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}`;
const osloNowLocal = (ms = Date.now()) => `${timeStr(osloParts(new Date(ms)))}:00`;
const osloLocal = iso => `${timeStr(osloParts(new Date(iso)))}:00`;
const osloLocalMin = d => { const p = osloParts(d); return `${timeStr(p)}:${p.minute}` };
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const c1 = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Følt temperatur (vindavkjøling) og sola (NOAA-forenklet), som i Skjoldlab.
const feelsLike = (t, v) => (t <= 10 && v > 1.3) ? 13.12 + 0.6215 * t - 11.37 * (v * 3.6) ** 0.16 + 0.3965 * t * (v * 3.6) ** 0.16 : t;
function sunTime(dateIso, lat, lon, altitude, rising) {
  const rad = Math.PI / 180, d0 = new Date(dateIso + 'T12:00:00Z');
  const n = Math.round((d0 - Date.UTC(2000, 0, 1, 12)) / 86400000);
  const Jstar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Jstar) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jtransit = 2451545 + Jstar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const decl = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosH = (Math.sin(altitude * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null; // midnattssol eller mørketid
  const H = Math.acos(cosH) / rad;
  const J = Jtransit + (rising ? -H : H) / 360;
  return new Date((J - 2440587.5) * 86400000);
}

/** Solhøyden i grader for et tidspunkt (ms) og et sted. Under -0,833 er sola under horisonten. */
function solHøyde(ms, lat, lon) {
  const rad = Math.PI / 180, d = (ms - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const M = (357.5291 + 0.98560028 * d) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const decl = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const ra = Math.atan2(Math.sin(L * rad) * Math.cos(23.4397 * rad), Math.cos(L * rad));
  const H = (280.16 + 360.9856235 * d) * rad + lon * rad - ra; // stjernetid minus rektascensjon
  return Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(H)) / rad;
}

/** Per døgn 12 blokker à 2 timer {h, mm, wind, gust, day}, pluss gustMin og gustMax (Forhold → Nedbør og Vind). */
function forhold(H, times, date) {
  const blocks = Array.from({ length: 12 }, (_, b) => ({ h: b * 2, mm: null, wind: null, gust: null, day: b * 2 >= 6 && b * 2 < 18 }));
  const acc = blocks.map(() => ({ mm: 0, w: 0, n: 0, g: null }));
  for (let i = 0; i < times.length; i++) {
    if (times[i].slice(0, 10) !== date) continue;
    const b = Math.floor(Number(times[i].slice(11, 13)) / 2), a = acc[b];
    a.mm += H.precipitation?.[i] ?? 0; a.n++;
    if (H.wind_speed_10m?.[i] != null) a.w += H.wind_speed_10m[i];
    const g = H.wind_gusts_10m?.[i];
    if (g != null) a.g = Math.max(a.g ?? 0, g);
  }
  acc.forEach((a, b) => { if (a.n) Object.assign(blocks[b], { mm: r1(a.mm), wind: r1(a.w / a.n), gust: r1(a.g) }) });
  const gs = blocks.map(x => x.gust).filter(v => v != null);
  return { blocks2h: blocks, gustMin: gs.length ? r1(Math.min(...gs)) : null, gustMax: gs.length ? r1(Math.max(...gs)) : null };
}

/** Bygger svaret fra rådata i Open-Meteo-form (MET gjøres om til samme form i metToRaw). */
function buildFull(raw, place, now, nåMs) {
  const H = raw.hourly ?? {}, D = raw.daily ?? {}, C = raw.current ?? {};
  const times = H.time ?? [];
  const idxNow = Math.max(0, times.findIndex(t => t >= now.slice(0, 13)));
  const from = Math.max(0, idxNow - 24), to = Math.min(times.length, idxNow + 36);
  const hours = [];
  for (let i = from; i < to; i++) {
    hours.push({ t: times[i], temp: r1(H.temperature_2m?.[i]), feels: r1(H.apparent_temperature?.[i]), code: H.weather_code?.[i] ?? 0, isDay: !!H.is_day?.[i],
      precipProb: H.precipitation_probability?.[i] ?? 0, precip: r1(H.precipitation?.[i] ?? 0), wind: r1(H.wind_speed_10m?.[i]), gust: r1(H.wind_gusts_10m?.[i]), windDir: H.wind_direction_10m?.[i] ?? null });
  }
  const dt = D.time ?? [];
  const todayIdx = Math.max(0, dt.indexOf(now.slice(0, 10)));
  const days = [];
  for (let i = todayIdx; i < Math.min(dt.length, todayIdx + 10); i++) {
    days.push({ date: dt[i], hi: r1(D.temperature_2m_max?.[i]), lo: r1(D.temperature_2m_min?.[i]), code: D.weather_code?.[i] ?? 0, precipProb: D.precipitation_probability_max?.[i] ?? 0,
      precipSum: r1(D.precipitation_sum?.[i] ?? 0), sunrise: D.sunrise?.[i] ?? null, sunset: D.sunset?.[i] ?? null, uvMax: r1(D.uv_index_max?.[i]), windMax: r1(D.wind_speed_10m_max?.[i]), ...forhold(H, times, dt[i]) });
  }
  const today = days[0] ?? {};
  const y = todayIdx > 0 ? todayIdx - 1 : null;
  const pNow = H.pressure_msl?.[idxNow], p3 = H.pressure_msl?.[Math.max(0, idxNow - 3)];
  const trend = pNow == null || p3 == null ? 'steady' : pNow - p3 > 1 ? 'rising' : p3 - pNow > 1 ? 'falling' : 'steady';
  let nextRain = null;
  for (let i = idxNow; i < times.length; i++) if ((H.precipitation?.[i] ?? 0) >= 0.1) { nextRain = { t: times[i], mm: r1(H.precipitation[i]) }; break }
  const code = C.weather_code ?? H.weather_code?.[idxNow] ?? 0, isDay = C.is_day != null ? !!C.is_day : !!H.is_day?.[idxNow];
  const daylight = today.sunrise && today.sunset ? Math.round((Date.parse(today.sunset) - Date.parse(today.sunrise)) / 60000) : null;
  return {
    place,
    current: { temp: r1(C.temperature_2m ?? H.temperature_2m?.[idxNow]), feels: r1(C.apparent_temperature ?? H.apparent_temperature?.[idxNow]), code, text: wmoText(code), isDay,
      wind: r1(C.wind_speed_10m ?? H.wind_speed_10m?.[idxNow]), gust: r1(C.wind_gusts_10m ?? H.wind_gusts_10m?.[idxNow]), windDir: C.wind_direction_10m ?? H.wind_direction_10m?.[idxNow] ?? null,
      humidity: C.relative_humidity_2m ?? H.relative_humidity_2m?.[idxNow] ?? null, dew: r1(H.dew_point_2m?.[idxNow]), pressure: r1(C.pressure_msl ?? pNow), pressureTrend: trend,
      visibility: H.visibility?.[idxNow] != null ? Math.round(H.visibility[idxNow] / 100) / 10 : null, uv: r1(H.uv_index?.[idxNow] ?? 0), precip: r1(C.precipitation ?? H.precipitation?.[idxNow] ?? 0) },
    today: { hi: today.hi ?? null, lo: today.lo ?? null, sunrise: today.sunrise ?? null, sunset: today.sunset ?? null, daylight, precipSum: today.precipSum ?? 0, precipProb: today.precipProb ?? 0 },
    yesterday: y == null ? null : { hi: r1(D.temperature_2m_max?.[y]), lo: r1(D.temperature_2m_min?.[y]) },
    hours, days, moon: moonOf(new Date(nåMs)), nextRain, kind: weatherKindOf(code, isDay),
    kildeUrl: 'https://api.met.no/',
    updatedAt: new Date(nåMs).toISOString(),
  };
}

const HOURLY = 'temperature_2m,apparent_temperature,weather_code,is_day,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,relative_humidity_2m,dew_point_2m,pressure_msl,visibility,uv_index';
const DAILY = 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max';
const CURRENT = 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m,relative_humidity_2m,pressure_msl,precipitation';
const omP = p => `latitude=${rund4(p.lat)}&longitude=${rund4(p.lon)}`;
const urlFyll = p => `${OM}/forecast?${omP(p)}&timezone=Europe%2FOslo&past_days=1&forecast_days=10&wind_speed_unit=ms&current=${CURRENT}&hourly=${HOURLY}&daily=${DAILY}`;
const urlEcmwf = p => `${OM}/forecast?${omP(p)}&timezone=Europe%2FOslo&forecast_days=8&models=ecmwf_ifs025`
  + '&hourly=temperature_2m,precipitation,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code';
const urlMet = p => `${MET}/locationforecast/2.0/complete?lat=${rund4(p.lat)}&lon=${rund4(p.lon)}`;

/** Eksempeldata i Open-Meteo-form, deterministisk ut fra dato og sted (bare demo og tester). */
function mockRaw(p, baseMs = Date.now(), { fra = -1, til = 7 } = {}) {
  const n = osloParts(new Date(baseMs));
  const day0 = new Date(Date.UTC(+n.year, +n.month - 1, +n.day));
  const iso = d => d.toISOString().slice(0, 10);
  const seed = p.lat + p.lon;
  const hourly = { time: [], temperature_2m: [], apparent_temperature: [], weather_code: [], is_day: [], precipitation_probability: [], precipitation: [],
    wind_speed_10m: [], wind_gusts_10m: [], wind_direction_10m: [], relative_humidity_2m: [], dew_point_2m: [], pressure_msl: [], visibility: [], uv_index: [] };
  const daily = { time: [], temperature_2m_max: [], temperature_2m_min: [], weather_code: [], precipitation_probability_max: [], precipitation_sum: [], sunrise: [], sunset: [],
    uv_index_max: [], wind_speed_10m_max: [], sunshine_duration: [], snowfall_sum: [] };
  const north = (p.lat - 59) / 10;
  for (let d = fra; d < til; d++) {
    const date = new Date(day0.getTime() + d * 86400000), ds = iso(date);
    const rainy = d === 1 || d === 4 || d === -3 ? 1 : 0, base0 = 7 - north * 6 + Math.sin(d + seed) * 2;
    let hi = -99, lo = 99, sum = 0, pmax = 0;
    for (let h = 0; h < 24; h++) {
      const temp = base0 + 4 * Math.sin(((h - 8) / 24) * 2 * Math.PI) - rainy;
      const mm = rainy && h > 9 && h < 18 ? 0.4 + 0.3 * Math.sin(h) : 0;
      const prob = rainy ? 70 + (h % 3) * 8 : d === 0 && h > 15 ? 25 : 5;
      const dayH = h >= 8 && h < 17;
      hourly.time.push(`${ds}T${String(h).padStart(2, '0')}:00`);
      hourly.temperature_2m.push(r1(temp)); hourly.apparent_temperature.push(r1(temp - 2.5)); hourly.weather_code.push(rainy && mm ? 61 : h % 5 === 0 ? 3 : 2);
      hourly.is_day.push(dayH ? 1 : 0); hourly.precipitation_probability.push(prob); hourly.precipitation.push(r1(mm));
      hourly.wind_speed_10m.push(r1(3 + rainy * 3 + Math.sin(h / 3) * 1.5)); hourly.wind_gusts_10m.push(r1(7 + rainy * 5)); hourly.wind_direction_10m.push(200 + h * 3);
      hourly.relative_humidity_2m.push(70 + rainy * 20); hourly.dew_point_2m.push(r1(temp - 4)); hourly.pressure_msl.push(r1(1012 - rainy * 8 + h * 0.1));
      hourly.visibility.push(rainy ? 12000 : 35000); hourly.uv_index.push(dayH ? r1(1 + Math.sin(((h - 8) / 9) * Math.PI)) : 0);
      hi = Math.max(hi, temp); lo = Math.min(lo, temp); sum += mm; pmax = Math.max(pmax, prob);
    }
    daily.time.push(ds); daily.temperature_2m_max.push(r1(hi)); daily.temperature_2m_min.push(r1(lo)); daily.weather_code.push(rainy ? 63 : 2);
    daily.precipitation_probability_max.push(pmax); daily.precipitation_sum.push(r1(sum));
    daily.sunrise.push(`${ds}T0${8 + Math.round(north)}:0${Math.abs(d) % 10}`); daily.sunset.push(`${ds}T1${7 - Math.round(north)}:4${Math.abs(d) % 10}`);
    daily.uv_index_max.push(2); daily.wind_speed_10m_max.push(rainy ? 9 : 5);
    daily.sunshine_duration.push(rainy ? 600 : Math.round(3600 * (2 + Math.abs(Math.sin(d + seed)) * 3)));
    daily.snowfall_sum.push(hi < 1 && rainy ? 4 : 0);
  }
  return { hourly, daily, current: null };
}

/** Eksempeldata for ECMWF: litt varmere og våtere enn MET, med økende avvik utover i uka. */
function mockEcmwf(p, baseMs = Date.now()) {
  const y = mockRaw(p, baseMs);
  const H = y.hourly, D = y.daily;
  return {
    hourly: { time: H.time, temperature_2m: H.temperature_2m.map((v, i) => (v == null ? null : v + 0.4 + Math.sin(i / 5) * 0.8)), precipitation: H.precipitation.map((v, i) => Math.max(0, (v ?? 0) * 1.25 + (i % 9 === 0 ? 0.2 : 0))),
      weather_code: H.weather_code.map((v, i) => (i % 7 === 0 && v < 3 ? 3 : v)) },
    daily: { time: D.time, weather_code: D.weather_code.map((v, i) => (i % 3 === 2 ? 61 : v)), temperature_2m_max: D.temperature_2m_max.map((v, i) => (v == null ? null : v + 0.3 * i)), temperature_2m_min: D.temperature_2m_min.map((v, i) => (v == null ? null : v - 0.2 * i)),
      precipitation_sum: D.precipitation_sum.map((v, i) => Math.max(0, (v ?? 0) + (i % 3 === 1 ? 1.4 : -0.3))) },
  };
}

/** Svaret fra den falske datakilden (TORDEN_DATA=falsk) for Open-Meteo-kallene med daily= her. */
function falskOpenMeteo(u, nåMs) {
  const q = k => u.searchParams.get(k);
  const p = { lat: Number(q('latitude')), lon: Number(q('longitude')) };
  if (q('models')) return mockEcmwf(p, nåMs);
  const fra = -Number(q('past_days') || 0), til = Number(q('forecast_days') || 7);
  const raw = mockRaw(p, nåMs, { fra, til });
  const mnd = +osloParts(new Date(nåMs)).month, vinter = [11, 12, 1, 2, 3].includes(mnd);
  if (/snow_depth/.test(String(q('current')))) {
    raw.current = { temperature_2m: vinter ? -4 : 6, relative_humidity_2m: 82, snow_depth: vinter ? 0.42 : 0 };
    raw.daily.temperature_2m_max = raw.daily.temperature_2m_max.map(() => (vinter ? -2 : 9));
    raw.daily.snowfall_sum = raw.daily.snowfall_sum.map((_, i) => (vinter && i < 3 ? 2 : 0));
  }
  return raw;
}

/* ---------------- MET (api.met.no) → samme rådataform som Open-Meteo ---------------- */

/** MET-symbol → WMO-kode (så klienten har én kodeliste). */
function metToWmo(sym = '') {
  const s = String(sym);
  if (/thunder/.test(s)) return /heavy/.test(s) ? 99 : 95;
  if (/sleet/.test(s)) return /heavy/.test(s) ? 67 : 66;
  if (/snowshowers/.test(s)) return /heavy/.test(s) ? 86 : 85;
  if (/snow/.test(s)) return /heavy/.test(s) ? 75 : /light/.test(s) ? 71 : 73;
  if (/rainshowers/.test(s)) return /heavy/.test(s) ? 82 : /light/.test(s) ? 80 : 81;
  if (/rain/.test(s)) return /heavy/.test(s) ? 65 : /light/.test(s) ? 61 : 63;
  if (/fog/.test(s)) return 45;
  if (/^cloudy/.test(s)) return 3;
  if (/partlycloudy/.test(s)) return 2;
  if (/fair/.test(s)) return 1;
  return 0;
}

function metToRaw(met, p) {
  const ts = met?.properties?.timeseries ?? [];
  const hourly = { time: [], temperature_2m: [], apparent_temperature: [], weather_code: [], is_day: [], precipitation_probability: [], precipitation: [],
    wind_speed_10m: [], wind_gusts_10m: [], wind_direction_10m: [], relative_humidity_2m: [], dew_point_2m: [], pressure_msl: [], visibility: [], uv_index: [] };
  const byDay = new Map();
  for (const t of ts) {
    const nxt = t.data?.next_1_hours ?? t.data?.next_6_hours;
    if (!t.data?.next_1_hours && hourly.time.length && Date.parse(t.time) - Date.parse(ts[0].time) < 60 * 3600e3) continue; // timesverdier først, 6-timers senere
    const d = t.data?.instant?.details ?? {};
    const sym = nxt?.summary?.symbol_code ?? '';
    const local = osloLocal(t.time), date = local.slice(0, 10);
    const temp = d.air_temperature ?? null, wind = d.wind_speed ?? null;
    const mm = nxt?.details?.precipitation_amount ?? 0;
    const prob = nxt?.details?.probability_of_precipitation ?? (mm > 0 ? 60 : 5);
    // Symboler som regn og overskyet sier ikke om det er dag eller natt. Da avgjør sola på stedet.
    const night = /_night/.test(sym) || (!/_day/.test(sym) && !/_polartwilight/.test(sym) && solHøyde(Date.parse(t.time), p.lat, p.lon) < -0.833);
    hourly.time.push(local); hourly.temperature_2m.push(temp); hourly.apparent_temperature.push(temp == null ? null : Math.round(feelsLike(temp, wind ?? 0) * 10) / 10);
    hourly.weather_code.push(metToWmo(sym)); hourly.is_day.push(night ? 0 : 1); hourly.precipitation_probability.push(Math.round(prob)); hourly.precipitation.push(t.data?.next_1_hours ? mm : mm / 6);
    hourly.wind_speed_10m.push(wind); hourly.wind_gusts_10m.push(d.wind_speed_of_gust ?? null); hourly.wind_direction_10m.push(d.wind_from_direction ?? null);
    hourly.relative_humidity_2m.push(d.relative_humidity == null ? null : Math.round(d.relative_humidity)); hourly.dew_point_2m.push(d.dew_point_temperature ?? null);
    hourly.pressure_msl.push(d.air_pressure_at_sea_level ?? null); hourly.visibility.push(d.fog_area_fraction > 50 ? 1000 : null); hourly.uv_index.push(d.ultraviolet_index_clear_sky ?? null);
    const g = byDay.get(date) ?? { hi: -99, lo: 99, sum: 0, prob: 0, uv: 0, wind: 0, codes: {} };
    if (temp != null) { g.hi = Math.max(g.hi, temp); g.lo = Math.min(g.lo, temp) }
    g.sum += t.data?.next_1_hours ? mm : 0; g.prob = Math.max(g.prob, prob); g.uv = Math.max(g.uv, d.ultraviolet_index_clear_sky ?? 0); g.wind = Math.max(g.wind, wind ?? 0);
    const c = metToWmo(sym); const h = +local.slice(11, 13); if (h >= 9 && h <= 18) g.codes[c] = (g.codes[c] ?? 0) + 1;
    if (!t.data?.next_1_hours && t.data?.next_6_hours) g.sum += mm;
    byDay.set(date, g);
  }
  const daily = { time: [], temperature_2m_max: [], temperature_2m_min: [], weather_code: [], precipitation_probability_max: [], precipitation_sum: [], sunrise: [], sunset: [], uv_index_max: [], wind_speed_10m_max: [] };
  for (const [date, g] of byDay) {
    const code = +(Object.entries(g.codes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 2);
    const up = sunTime(date, p.lat, p.lon, -0.833, true), down = sunTime(date, p.lat, p.lon, -0.833, false);
    daily.time.push(date); daily.temperature_2m_max.push(g.hi === -99 ? null : g.hi); daily.temperature_2m_min.push(g.lo === 99 ? null : g.lo);
    daily.weather_code.push(code); daily.precipitation_probability_max.push(Math.round(g.prob)); daily.precipitation_sum.push(Math.round(g.sum * 10) / 10);
    daily.sunrise.push(up ? osloLocalMin(up) : null); daily.sunset.push(down ? osloLocalMin(down) : null); daily.uv_index_max.push(g.uv); daily.wind_speed_10m_max.push(g.wind);
  }
  return { hourly, daily, current: null };
}

/** Legger Open-Meteo inn der MET mangler: timene før MET starter (i går og i dag tidligere), i går, sikt og UV. */
function mergeRaw(met, om) {
  if (!om?.hourly?.time) return met;
  const H = met.hourly, O = om.hourly;
  const first = H.time[0] ?? '9999';
  const pre = O.time.map((t, i) => [t, i]).filter(([t]) => t < first);
  for (const k of Object.keys(H)) H[k] = [...pre.map(([, i]) => O[k]?.[i] ?? null), ...H[k]];
  const idx = new Map(O.time.map((t, i) => [t, i]));
  H.time.forEach((t, i) => { const j = idx.get(t); if (j == null) return; if (H.visibility[i] == null) H.visibility[i] = O.visibility?.[j] ?? null; if (H.uv_index[i] == null) H.uv_index[i] = O.uv_index?.[j] ?? null });
  const D = met.daily, OD = om.daily ?? {};
  const firstDay = D.time[0] ?? '9999';
  const preD = (OD.time ?? []).map((t, i) => [t, i]).filter(([t]) => t < firstDay);
  for (const k of Object.keys(D)) D[k] = [...preD.map(([, i]) => OD[k]?.[i] ?? null), ...D[k]];
  D.time.forEach((t, i) => { const j = (OD.time ?? []).indexOf(t); if (j >= 0) { D.sunrise[i] = OD.sunrise?.[j] ?? D.sunrise[i]; D.sunset[i] = OD.sunset?.[j] ?? D.sunset[i] } });
  return met;
}

/** WMO-kode → ikonnøkkel: clear, partly, cloudy, fog, drizzle, rain, sleet, snow, thunder. */
function iconOf(code) {
  const c = Number(code) || 0;
  if (c >= 95) return 'thunder';
  if (c === 56 || c === 57 || c === 66 || c === 67) return 'sleet';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if ((c >= 61 && c <= 65) || (c >= 80 && c <= 82)) return 'rain';
  if (c >= 51 && c <= 55) return 'drizzle';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloudy';
  if (c === 1 || c === 2) return 'partly';
  return 'clear';
}

/** Timedata for detaljarkene, 7 dager × 24 timer. MET først; det MET ikke har, fylles fra Open-Meteo. */
function buildDetail(primary, fill, from, nDays = 7) {
  const idx = raw => new Map((raw?.hourly?.time ?? []).map((t, i) => [t.slice(0, 13), i]));
  const P = primary?.hourly ?? {}, F = fill?.hourly ?? {}, pi = idx(primary), fi = idx(fill);
  const val = (key, t) => { const i = pi.get(t), j = fi.get(t); const a = i != null ? P[key]?.[i] : null; return a != null ? a : j != null ? F[key]?.[j] ?? null : null };
  const days = [];
  for (let d = 0; d < nDays; d++) {
    const date = addDays(from, d), hours = [];
    for (let h = 0; h < 24; h++) {
      const t = `${date}T${String(h).padStart(2, '0')}`;
      const metHas = pi.has(t) && P.temperature_2m?.[pi.get(t)] != null;
      const vis = val('visibility', t);
      hours.push({ time: `${t}:00`, temp: r1(val('temperature_2m', t)), feels: r1(val('apparent_temperature', t)), humidity: val('relative_humidity_2m', t) == null ? null : Math.round(val('relative_humidity_2m', t)),
        uv: r1(val('uv_index', t)), precip: r1(val('precipitation', t)), precipProb: val('precipitation_probability', t) == null ? null : Math.round(val('precipitation_probability', t)),
        wind: r1(val('wind_speed_10m', t)), gust: r1(val('wind_gusts_10m', t)), windDir: val('wind_direction_10m', t), pressure: r1(val('pressure_msl', t)),
        visibility: vis == null ? null : Math.round(vis / 100) / 10, code: val('weather_code', t), src: metHas ? 'met' : fi.has(t) ? 'open-meteo' : null });
    }
    days.push({ date, hours });
  }
  return { days, sources: { primary: 'MET Norway', fill: 'Open-Meteo (timer MET ikke har, og sikt)' } };
}

/** Sol og måne for 7 dager. */
function buildSunMoon(raw, place, from, nDays = 7) {
  const D = raw?.daily ?? {};
  const out = [];
  for (let d = 0; d < nDays; d++) {
    const date = addDays(from, d), i = (D.time ?? []).indexOf(date);
    let sunrise = i >= 0 ? D.sunrise?.[i] ?? null : null, sunset = i >= 0 ? D.sunset?.[i] ?? null : null;
    if (!sunrise && place) { const up = sunTime(date, place.lat, place.lon, -0.833, true); sunrise = up ? osloLocalMin(up) : null }
    if (!sunset && place) { const dn = sunTime(date, place.lat, place.lon, -0.833, false); sunset = dn ? osloLocalMin(dn) : null }
    const daylight = sunrise && sunset ? Math.round((Date.parse(sunset) - Date.parse(sunrise)) / 60000) : null;
    const m = moonOf(new Date(`${date}T12:00:00Z`));
    out.push({ date, sunrise, sunset, daylight, moon: { phase: m.phase, illum: m.illum, name: m.name } });
  }
  return out;
}

/**
 * MET mot ECMWF på værsiden. Feltene heter yr (MET) og pent (ECMWF IFS 0,25° fra Open-Meteo), som i Skjoldlab, så klienten
 * er den samme. agreement etter snittavviket i makstemperatur: < 1,5° good, < 3° mid, ellers bad. diff = MET maks − ECMWF maks.
 */
const ECMWF_LABEL = 'ECMWF';
function buildPentCompare(yrRaw, pentRaw, now) {
  const day = raw => new Map((raw?.daily?.time ?? []).map((d, i) => [d, { icon: iconOf(raw.daily.weather_code?.[i]), code: raw.daily.weather_code?.[i] ?? null,
    max: c1(raw.daily.temperature_2m_max?.[i]), min: c1(raw.daily.temperature_2m_min?.[i]), precip: c1(raw.daily.precipitation_sum?.[i] ?? 0) }]));
  const Y = day(yrRaw), E = day(pentRaw), today = now.slice(0, 10);
  const dates = [...new Set([...Y.keys(), ...E.keys()])].filter(d => d >= today).sort().slice(0, 7);
  const diffs = [];
  const days = dates.map(date => {
    const yr = Y.get(date) ?? null, pent = E.get(date) ?? null;
    const diff = yr?.max != null && pent?.max != null ? Math.round(yr.max - pent.max) : null;
    if (yr?.max != null && pent?.max != null) diffs.push(Math.abs(yr.max - pent.max));
    return { date, yr, pent, diff };
  });
  const hs = raw => new Map((raw?.hourly?.time ?? []).map((t, i) => [t.slice(0, 13), { temp: c1(raw.hourly.temperature_2m?.[i]), precip: c1(raw.hourly.precipitation?.[i] ?? 0), icon: raw.hourly.weather_code ? iconOf(raw.hourly.weather_code[i]) : null }]));
  const YH = hs(yrRaw), EH = hs(pentRaw);
  const times = [...new Set([...YH.keys(), ...EH.keys()])].filter(t => t >= now.slice(0, 13)).sort().slice(0, 24);
  const hours = times.map(t => ({ time: `${t}:00`, yr: YH.get(t) ?? null, pent: EH.get(t) ?? null }));
  const avg = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;
  return { agreement: avg == null ? null : avg < 1.5 ? 'good' : avg < 3 ? 'mid' : 'bad', avgDiff: avg == null ? null : c1(avg), days, hours,
    label: ECMWF_LABEL, sources: { yr: 'MET Norway', pent: 'ECMWF IFS 0,25° via Open-Meteo (models=ecmwf_ifs025)' } };
}

// Hvor enige er de om én dag: 100 = likt, ned mot 0 ved store avvik i maks/min og nedbør.
function agreeOf(a, b) {
  if (!a || !b || a.hi == null || b.hi == null) return null;
  const dHi = Math.abs(a.hi - b.hi), dLo = Math.abs((a.lo ?? 0) - (b.lo ?? 0)), dMm = Math.abs((a.mm ?? 0) - (b.mm ?? 0));
  return Math.max(0, Math.min(100, Math.round(100 - dHi * 12 - dLo * 8 - Math.min(40, dMm * 6))));
}

/** «MET mot ECMWF» i den eldre formen (/api/weather/compare): 24 timer og 7 dager side om side. */
function buildCompare(yrRaw, ecRaw, place, now, nåMs) {
  const series = raw => new Map((raw?.hourly?.time ?? []).map((t, i) => [t, { temp: c1(raw.hourly.temperature_2m?.[i]), mm: c1(raw.hourly.precipitation?.[i] ?? 0) }]));
  const Y = series(yrRaw), E = series(ecRaw);
  const times = [...new Set([...Y.keys(), ...E.keys()])].filter(t => t >= now).sort().slice(0, 24);
  const hours = times.map(t => ({ t, yr: Y.get(t) ?? null, ecmwf: E.get(t) ?? null }));
  const daysOf = raw => new Map((raw?.daily?.time ?? []).map((d, i) => [d, { hi: c1(raw.daily.temperature_2m_max?.[i]), lo: c1(raw.daily.temperature_2m_min?.[i]), mm: c1(raw.daily.precipitation_sum?.[i] ?? 0) }]));
  const YD = daysOf(yrRaw), ED = daysOf(ecRaw), today = now.slice(0, 10);
  const dates = [...new Set([...YD.keys(), ...ED.keys()])].filter(d => d >= today).sort().slice(0, 7);
  const days = dates.map(date => {
    const yr = YD.get(date) ?? null, ecmwf = ED.get(date) ?? null;
    return { date, yr, ecmwf, diffHi: yr?.hi != null && ecmwf?.hi != null ? c1(ecmwf.hi - yr.hi) : null, agree: agreeOf(yr, ecmwf) };
  });
  const scores = days.map(d => d.agree).filter(x => x != null);
  return { place, hours, days, agreement: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    sources: { yr: 'MET Norway', ecmwf: 'ECMWF IFS via Open-Meteo' }, updatedAt: new Date(nåMs).toISOString() };
}

/**
 * Norden: der MET har sine egne modeller (MEPS 2,5 km over Skandinavia, Finland og Baltikum, og AROME-Arctic over
 * Svalbard). Grovt avgrenset; utenfor brukes Open-Meteo (weatherFull).
 */
const iNorden = p => (p.lat >= 54 && p.lat <= 72.5 && p.lon >= 3 && p.lon <= 32) || (p.lat > 72.5 && p.lat <= 82 && p.lon >= 5 && p.lon <= 40);

/* ---------------- Rediger Vær, skiføret og Glimt · ukas vær ---------------- */

const VAER_CARDS = ['na', 'ski', 'timer', 'dager10', 'yrstorm', 'vind', 'mane', 'detaljer', 'glimtuka'];
const NORDMARKA = { name: 'Nordmarka', lat: 59.99, lon: 10.67, url: 'https://skisporet.no/' };

function wax41({ tempC, newCm = 0, refrozen = false }) {
  if (refrozen) return { grip: 'Blå klister', short: 'blå klister' };
  if (tempC <= -10) return { grip: 'Grønn (V20)', short: 'grønn' };
  if (tempC <= -3) return newCm >= 2 ? { grip: 'Blå (V30)', short: 'blå' } : { grip: 'Blå ekstra (V40)', short: 'blå ekstra' };
  if (tempC <= 0) return { grip: 'Fiolett (V45)', short: 'fiolett' };
  return { grip: 'Rød (V55) eller universalklister', short: 'rød' };
}
const glide41 = t => (t <= -8 ? 'kald' : t <= -2 ? 'universal' : 'varm');

const CHARS39 = [
  { id: 'sky', name: 'Sky', desc: 'den rolige' },
  { id: 'ugle', name: 'Ugle', desc: 'tallknuseren' },
  { id: 'spire', name: 'Spire', desc: 'ut og lek' },
];
const CHAR_ALIAS = { glimt: 'sky', natt: 'sky', drape: 'spire', gris: 'spire', stjerne: 'sky', halo: 'sky', boble: 'sky' };
const WD = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const n1 = v => String(r1(v)).replace('.', ',');
const sgn = v => (v > 0 ? `+${n1(v)}` : v < 0 ? `−${n1(-v)}` : '±0');
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const joinNo = a => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} og ${a[a.length - 1]}`);
const wdOf = d => WD[new Date(`${d}T12:00:00Z`).getUTCDay()];

function weekOf(days) {
  const n = days.length || 1;
  const avgMax = days.reduce((a, d) => a + d.max, 0) / n, avgMin = days.reduce((a, d) => a + d.min, 0) / n;
  return { from: days[0]?.date ?? null, to: days[days.length - 1]?.date ?? null, avgMax: r1(avgMax), avgMin: r1(avgMin), avgTemp: r1((avgMax + avgMin) / 2),
    precipMm: r1(days.reduce((a, d) => a + d.mm, 0)), sunHours: r1(days.reduce((a, d) => a + d.sunH, 0)), rainDays: days.filter(d => d.mm >= 1).length,
    days: days.map(d => ({ date: d.date, wd: wdOf(d.date), max: r1(d.max), min: r1(d.min), mm: r1(d.mm), sunH: r1(d.sunH), wind: r1(d.wind), code: d.code, cond: wmoText(d.code) })) };
}
const clothesFor = avgMax => (avgMax < 3 ? 'Vinterjakke' : avgMax < 8 ? 'Varm jakke' : avgMax < 13 ? 'Lett jakke' : avgMax < 18 ? 'Genser' : 'T-skjorte');
const bestDayOf = days => days.map(d => ({ d, s: d.max - 1.5 * d.mm - 0.4 * d.wind + 0.3 * d.sunH })).sort((a, b) => b.s - a.s)[0]?.d ?? null;

/** Glimt · ukas vær: forrige uke (raw 0–6) mot denne (7–13), med tekst i figurens stemme. */
function summarize(raw, char = 'sky') {
  const last = weekOf(raw.slice(0, 7)), cur = weekOf(raw.slice(7, 14));
  const diff = { temp: r1(cur.avgTemp - last.avgTemp), precipMm: r1(cur.precipMm - last.precipMm), sunHours: r1(cur.sunHours - last.sunHours) };
  const best = bestDayOf(raw.slice(7, 14));
  const wet = cur.days.filter(d => d.mm >= 1);
  const clothes = clothesFor(cur.avgMax);
  const warmer = diff.temp >= 0.5 ? 'litt varmere' : diff.temp <= -0.5 ? 'litt kaldere' : 'omtrent like varm';
  const wetter = diff.precipMm >= 2 ? 'våtere' : diff.precipMm <= -2 ? 'tørrere' : 'omtrent like våt';
  const bestTxt = best ? `${cap(wdOf(best.date))} · ${Math.round(best.max)}°${best.sunH >= 3 ? ' og sol' : best.mm < 0.5 ? ' og oppholdsvær' : ''}` : '–';
  let text;
  if (char === 'ugle') {
    text = `Snittet denne uka er ${n1(cur.avgTemp)}° (${sgn(diff.temp)}° mot forrige uke). Nedbør ${n1(cur.precipMm)} mm mot ${n1(last.precipMm)} mm, sol ${n1(cur.sunHours)} t mot ${n1(last.sunHours)} t. ${cur.rainDays} av 7 dager med regn.`;
  } else if (char === 'spire') {
    text = `${best ? `${cap(wdOf(best.date))} er beste dag ute – ${Math.round(best.max)}° ${best.sunH >= 3 ? 'og sol' : 'og stort sett tørt'}.` : 'Uka ser grå ut.'} ${wet.length ? `Ta med paraply ${joinNo(wet.map(d => d.wd))}.` : 'Paraplyen kan bli hjemme.'} ${clothes} holder.`;
  } else {
    text = `Uka blir ${warmer} ${warmer.startsWith('omtrent') ? 'som' : 'enn'} forrige uke, og ${wetter}. Snittet ligger rundt ${Math.round(cur.avgTemp)}°.${wet.length ? ` Regn ${joinNo(wet.map(d => d.wd))}` : ' Lite regn'}${best ? `, og ${wdOf(best.date)} ser finest ut.` : '.'}`;
  }
  const tiles = [
    { k: 'temp', label: 'TEMP', value: `${Math.round(cur.avgTemp)}°`, sub: `${sgn(diff.temp)}° mot forrige uke` },
    { k: 'precip', label: 'NEDBØR', value: `${Math.round(cur.precipMm)} mm`, sub: `(forrige ${Math.round(last.precipMm)} mm)` },
    { k: 'sun', label: 'SOL', value: `${Math.round(cur.sunHours)} t`, sub: `(forrige ${Math.round(last.sunHours)} t)` },
  ];
  const highlights = [
    { k: 'best', label: 'Beste dag ute', text: bestTxt, date: best?.date ?? null },
    { k: 'umbrella', label: 'Paraply', text: wet.length ? cap(joinNo(wet.map(d => d.wd))) : 'Ikke nødvendig', dates: wet.map(d => d.date) },
    { k: 'clothes', label: 'Klær', text: clothes },
  ];
  return { text, thisWeek: cur, lastWeek: last, diff, tiles, highlights };
}

// Min posisjon: navnet på stedet når Kartverket ikke har noe.
const KNOWN = [['Oslo', 59.9139, 10.7522], ['Majorstuen', 59.9296, 10.7146], ['Grünerløkka', 59.9235, 10.7590], ['Frogner', 59.9201, 10.7067], ['Bergen', 60.3913, 5.3221],
  ['Trondheim', 63.4305, 10.3951], ['Tromsø', 69.6492, 18.9553], ['Hafjell', 61.2331, 10.4372], ['Stavanger', 58.9700, 5.7331], ['Kristiansand', 58.1467, 7.9956]];
const km = (a, b, c, d) => { const R = 6371, x = ((c - a) * Math.PI) / 180, y = ((d - b) * Math.PI) / 180; const h = Math.sin(x / 2) ** 2 + Math.cos((a * Math.PI) / 180) * Math.cos((c * Math.PI) / 180) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) };

// Bruk samme liste med kjente steder for «Min posisjon» i appene og på nett.
function kjentSted(lat, lon) {
  const [navn, avstand] = KNOWN.map(([x, a, c]) => [x, km(lat, lon, a, c)]).sort((x, y) => x[1] - y[1])[0];
  return avstand < 15 ? navn : null;
}

/* ---------------- Rutene ---------------- */

/**
 * Lager værappen. henter: src/hent.js, store: src/db.js, steder: src/steder.js, fullstendig: fyller tidssone og høyde for et
 * nytt sted (app.js), HttpFeil: feiltypen i app.js, nå: klokka.
 */
function lagVaerappen({ henter, store, steder, fullstendig, HttpFeil, nå = Date.now, log = () => {} }) {
  const j = (url, o) => henter.json(url, o).then(r => r.data);
  const kv = {
    hent: (b, k, d) => store.kv.hent(b, k, d),
    sett: (b, k, v) => store.kv.sett(b, k, v),
  };

  // ── stedene (Mine steder) ──────────────────────────────────────────────────
  const tilPlace = s => ({ id: s.id, name: s.navn, lat: s.lat, lon: s.lon, region: s.beskrivelse || '' });
  const placesOf = b => { const rader = store.steder.alle(b); return rader.length ? rader.map(tilPlace) : DEFAULT_PLACES };
  /** Første endring: standardstedene blir vanlige steder i Mine steder. */
  function seed(b) {
    if (store.steder.alle(b).length) return;
    for (const p of DEFAULT_PLACES) store.steder.lagre(b, { id: stedId(p.lat, p.lon), navn: p.name, beskrivelse: p.region, land: 'NO', lat: p.lat, lon: p.lon, hoyde: null, tz: 'Europe/Oslo' });
  }
  /** «oslo» og de andre standard-id-ene peker på de lagrede stedene etter at listen er lagret. */
  const radId = id => (PLACES[id] ? stedId(PLACES[id].lat, PLACES[id].lon) : id);
  const ownOf = (b, id) => { if (!id) return null; const l = placesOf(b); return l.find(x => x.id === id) ?? l.find(x => x.id === radId(id)) ?? null };
  const coord = (v, lim) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && Math.abs(n) <= lim ? Math.round(n * 1e4) / 1e4 : null };

  /** Stedet for ?place=, ?lat=&lon=&name= eller standard (Oslo). */
  function placeFor(b, q) {
    const own = ownOf(b, q.place);
    if (own) return { id: q.place, name: own.name, lat: own.lat, lon: own.lon, region: own.region };
    const d = PLACES[String(q.place ?? '').toLowerCase()];
    if (d) return d;
    const lat = coord(q.lat, 90), lon = coord(q.lon, 180);
    if (lat != null && lon != null) return { id: 'pos', name: typeof q.name === 'string' && q.name.trim() ? q.name.trim().slice(0, 60) : 'Min posisjon', lat, lon };
    return PLACES.oslo;
  }

  // Et tomt svar må ikke bli tolket som klart vær og null grader i appene.
  const prognose = async (url, valg) => {
    const data = await j(url, valg);
    const met = data?.properties?.timeseries;
    const timer = data?.hourly;
    const gyldig = url.startsWith(MET)
      ? met?.some(t => Number.isFinite(t.data?.instant?.details?.air_temperature))
      : timer?.time?.length && timer.temperature_2m?.some(Number.isFinite);
    if (!gyldig) throw new Error('Mangler temperaturvarsel.');
    return data;
  };

  // ── værsiden ───────────────────────────────────────────────────────────────
  async function weatherFull(p, source = 'met') {
    const nåMs = nå(), now = osloNowLocal(nåMs), from = now.slice(0, 10);
    const extra = (raw, fill, pentRaw, pentErr) => { const detail = buildDetail(raw, fill, from); return { detail, hours7: detail.days.flatMap(d => d.hours), sunMoon: buildSunMoon(raw, p, from),
      compare: pentRaw ? buildPentCompare(raw, pentRaw, now) : { agreement: null, avgDiff: null, days: [], hours: [], label: ECMWF_LABEL, error: pentErr ?? 'ECMWF svarte ikke' } } };
    const [met, om, ec] = await Promise.allSettled([source === 'open-meteo' ? Promise.reject(new Error('av')) : prognose(urlMet(p), { kilde: 'MET Norway' }),
      prognose(urlFyll(p), OM_VALG), prognose(urlEcmwf(p), OM_VALG)]);
    const omRaw = om.status === 'fulfilled' ? om.value : null, ecRaw = ec.status === 'fulfilled' ? ec.value : null;
    if (ec.status === 'rejected') log('Værappen: ECMWF: ' + ec.reason?.message);
    // Utenfor Norden har MET bare ECMWF (cirka 9 km). Der brukes Open-Meteo, som velger landets egen modell (UKMO, DWD ICON,
    // Météo-France …). MET er reserve når Open-Meteo ikke svarer.
    if (omRaw && !iNorden(p)) {
      return { ...buildFull(omRaw, p, now, nåMs), ...extra(omRaw, null, ecRaw), kildeUrl: 'https://open-meteo.com/', source: 'open-meteo',
        modell: 'Open-Meteo, beste modell for stedet', credit: 'Data fra Open-Meteo (CC BY 4.0)' };
    }
    if (met.status === 'fulfilled') {
      try {
        const raw = mergeRaw(metToRaw(met.value, p), omRaw);
        return { ...buildFull(raw, p, now, nåMs), ...extra(raw, omRaw, ecRaw), source: omRaw ? 'met+open-meteo' : 'met', credit: 'Data fra MET Norway (CC BY 4.0)' };
      } catch (e) { log('Værappen: MET-tolking: ' + e.message) }
    } else if (source !== 'open-meteo') log('Værappen: MET: ' + met.reason?.message);
    if (omRaw) return { ...buildFull(omRaw, p, now, nåMs), ...extra(omRaw, null, ecRaw), source: 'open-meteo', credit: 'Data fra Open-Meteo (CC BY 4.0)' };
    throw new HttpFeil(502, 'Kunne ikke hente været fra MET eller Open-Meteo. Prøv igjen senere.');
  }

  async function weatherCompare(p) {
    const nåMs = nå(), now = osloNowLocal(nåMs);
    const [met, ec] = await Promise.allSettled([prognose(urlMet(p), { kilde: 'MET Norway' }), prognose(urlEcmwf(p), OM_VALG)]);
    const yr = met.status === 'fulfilled' ? (() => { try { return metToRaw(met.value, p) } catch (e) { return null } })() : null;
    const ecRaw = ec.status === 'fulfilled' ? ec.value : null;
    if (!yr && !ecRaw) throw new HttpFeil(502, 'Kunne ikke hente værmodellene. Prøv igjen senere.');
    return { ...buildCompare(yr, ecRaw, p, now, nåMs), ...(yr ? {} : { error: 'MET svarte ikke' }), ...(ecRaw ? {} : { error: 'ECMWF (Open-Meteo) svarte ikke' }) };
  }

  // ── skiføret (Nordmarka, Open-Meteo) ───────────────────────────────────────
  async function skiData() {
    const d = await j(`${OM}/forecast?latitude=${NORDMARKA.lat}&longitude=${NORDMARKA.lon}&timezone=Europe%2FOslo&past_days=3&forecast_days=1`
      + '&current=temperature_2m,relative_humidity_2m,snow_depth&daily=snowfall_sum,temperature_2m_max', { kilde: 'Open-Meteo', standardMs: 15 * 60e3 });
    const cur = d.current ?? {};
    const fall = (d.daily?.snowfall_sum ?? []).slice(0, 3).reduce((a, x) => a + (x ?? 0), 0);
    const maxes = (d.daily?.temperature_2m_max ?? []).filter(x => typeof x === 'number');
    return { snowCm: Math.round((cur.snow_depth ?? 0) * 100), newCm: Math.round(fall), tempC: Math.round(cur.temperature_2m ?? 0), humidity: Math.round(cur.relative_humidity_2m ?? 0),
      maxC: Math.round(d.daily?.temperature_2m_max?.at(-1) ?? 0), thawC: maxes.length ? Math.max(...maxes) : 0 };
  }
  async function ski41(b) {
    if ((kv.hent(b, 'vaer_layout', {}) ?? {}).ski === false) return null;
    let s;
    try { s = await skiData() } catch (e) { return null }
    if (!(s.snowCm >= 15)) return null;
    const refrozen = s.maxC > 0 && s.tempC < -1;
    const w = wax41({ tempC: s.tempC, newCm: s.newCm, refrozen });
    const g = glide41(s.tempC);
    const what = s.newCm >= 2 ? 'Nysnø' : refrozen ? 'Gjenfrosset' : 'Fint skiføre';
    return { text: `${what} i Nordmarka: ${s.snowCm} cm snø og ${s.tempC}°. Glimt anbefaler ${w.grip.charAt(0).toLowerCase()}${w.grip.slice(1)} i festesonen.`,
      chip: `Ski: ${w.short}`, wax: w.grip, grip: `Feste: ${w.grip}`, glide: `Glid: ${g}`, title: 'SKIFØRE · NORDMARKA', voice: 'Det er fint skiføre i marka i dag.',
      places: [{ name: NORDMARKA.name, lat: NORDMARKA.lat, lon: NORDMARKA.lon, snowCm: s.snowCm, newCm: s.newCm, tempC: s.tempC, humidity: s.humidity, url: NORDMARKA.url }], source: 'Open-Meteo' };
  }

  const layoutOut = b => { const l = kv.hent(b, 'vaer_layout', {}) ?? {}; return { order: Array.isArray(l.order) ? l.order : VAER_CARDS, hidden: Array.isArray(l.hidden) ? l.hidden : [], ski: l.ski !== false, glimt: l.glimt === 'top' ? 'top' : 'bottom', cards: VAER_CARDS } };

  // ── stedssøk: Kartverket i Norge og Open-Meteo for hele verden, samtidig ──
  // Kartverket har mange småsteder med navn som London og Strømstad (gårder, veier), så Open-Meteo spørres alltid.
  // Rekkefølgen: norske byer, tettsteder og bydeler først, så steder i utlandet etter folketall, så resten fra Kartverket.
  // Små bokstaver uten aksenter, så «Strømstad» og «Strömstad», «sverige» og «Sverige» blir like.
  const fold = v => String(v).toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  async function søk(q) {
    const t = String(q ?? '').trim().slice(0, 80);
    if (t.length < 2) return [];
    // «Strømstad sverige» eller «London, England»: Open-Meteo kjenner bare stedsnavnet. Da søkes det også uten det
    // siste ordet, og ordet brukes til å velge land eller region.
    const ord = t.split(/[\s,]+/).filter(Boolean);
    const LAND = { uk: 'gb', usa: 'us', storbritannia: 'gb', britain: 'gb' };
    const hint = ord.length > 1 ? (h => LAND[h] ?? h)(fold(ord[ord.length - 1])) : '';
    const omSøk = n => j(`${OM_GEO}/search?name=${encodeURIComponent(n)}&count=10&language=nb&format=json`, { kilde: 'Open-Meteo', standardMs: 7 * 864e5 })
      .then(d => d.results ?? []);
    const [kv, om, omUten] = await Promise.allSettled([steder.søk(['norge', 'norway', 'no'].includes(hint) ? ord.slice(0, -1).join(' ') : t), omSøk(t), hint.length >= 2 ? omSøk(ord.slice(0, -1).join(' ')) : Promise.resolve([])]);
    if (kv.status === 'rejected') log('Værappen: Kartverket: ' + kv.reason?.message);
    if (om.status === 'rejected') log('Værappen: Open-Meteo-søk: ' + om.reason?.message);
    if (kv.status === 'rejected' && om.status === 'rejected') throw om.reason;
    const passer = x => [x.country, x.admin1, x.country_code].some(v => v && fold(v).startsWith(hint));
    const medHint = (omUten.status === 'fulfilled' ? omUten.value : []).filter(passer);
    const omTreff = [...(om.status === 'fulfilled' ? om.value : []), ...medHint.filter(r => !(om.value ?? []).some(x => x.latitude === r.latitude && x.longitude === r.longitude))];
    let kvTreff = kv.status === 'fulfilled' ? kv.value : [];
    // Peker ordet på et annet land enn Norge, tas de norske treffene bort.
    if (medHint.length && !medHint.some(r => r.country_code === 'NO')) kvTreff = [];
    const norske = kvTreff.map(s => ({ name: s.navn, sub: s.beskrivelse, region: s.beskrivelse, country: 'Norge',
      lat: s.lat, lon: s.lon, source: 'kartverket' }));
    const verden = omTreff.map(r => ({ name: r.name, sub: [r.admin1, r.country].filter(Boolean).join(', '),
      region: r.admin1 ?? '', country: r.country ?? '', lat: rund4(r.latitude), lon: rund4(r.longitude), source: 'open-meteo',
      norsk: r.country_code === 'NO', folk: Number(r.population) || 0 }));
    const viktig = s => /^(By|Tettsted|Bydel|Kommune|Fylke)\b/.test(String(s.sub || ''));
    const nær = (a, b) => km(a.lat, a.lon, b.lat, b.lon) < 3;
    // Norske treff fra Open-Meteo bare når Kartverket ikke har stedet (eller ikke svarte).
    const utland = verden.filter(v => !norske.some(n => nær(n, v)) && (!v.norsk || !norske.length)).sort((a, b) => b.folk - a.folk);
    const ut = [...norske.filter(viktig), ...utland, ...norske.filter(s => !viktig(s))];
    return ut.slice(0, 15).map(({ norsk, folk, ...x }) => x);
  }

  // ── Glimt · ukas vær ───────────────────────────────────────────────────────
  async function rawDays(p) {
    const url = `${OM}/forecast?latitude=${rund4(p.lat)}&longitude=${rund4(p.lon)}&timezone=Europe%2FOslo&past_days=7&forecast_days=7&wind_speed_unit=ms`
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration,weather_code,wind_speed_10m_max';
    const D = (await j(url, { kilde: 'Open-Meteo', standardMs: 3 * 3600e3 })).daily ?? {};
    return (D.time ?? []).map((date, i) => ({ date, max: +D.temperature_2m_max?.[i] || 0, min: +D.temperature_2m_min?.[i] || 0, mm: +D.precipitation_sum?.[i] || 0,
      sunH: (+D.sunshine_duration?.[i] || 0) / 3600, wind: +D.wind_speed_10m_max?.[i] || 0, code: D.weather_code?.[i] ?? 0 }));
  }
  const charOf = (b, q) => { const c = CHAR_ALIAS[q] ?? q; if (CHARS39.some(x => x.id === c)) return c; const s = kv.hent(b, 'vaer_glimt_p', null); return CHARS39.some(x => x.id === s) ? s : 'sky' };
  async function weekSummary(b, q) {
    let p;
    const lat = coord(q.lat, 90), lon = coord(q.lon, 180);
    if (lat != null && lon != null) p = { name: typeof q.name === 'string' && q.name.trim() ? q.name.trim().slice(0, 60) : `${lat.toFixed(2)}, ${lon.toFixed(2)}`, lat, lon };
    else {
      const s = String(q.place ?? '').trim();
      const ll = s.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
      if (ll) p = { name: `${(+ll[1]).toFixed(2)}, ${(+ll[2]).toFixed(2)}`, lat: +ll[1], lon: +ll[2] };
      else if (!s) { const f = placesOf(b)[0]; p = { name: f.name, lat: f.lat, lon: f.lon } }
      else {
        const own = ownOf(b, s) ?? placesOf(b).find(x => String(x.name).toLowerCase() === s.toLowerCase()) ?? PLACES[s.toLowerCase()];
        if (!own) throw new HttpFeil(404, `Fant ikke stedet «${s.slice(0, 60)}».`);
        p = { name: own.name, lat: own.lat, lon: own.lon };
      }
    }
    const ch = charOf(b, q.char);
    const raw = await rawDays(p);
    if (raw.length < 14) throw new HttpFeil(502, 'Fikk ikke nok værdata for å sammenligne ukene.');
    const s = summarize(raw, ch);
    const c = CHARS39.find(x => x.id === ch);
    return { text: s.text, char: ch, charName: c.name, charDesc: c.desc, place: p, engine: 'lokal', source: 'open-meteo',
      thisWeek: s.thisWeek, lastWeek: s.lastWeek, diff: s.diff, tiles: s.tiles, highlights: s.highlights, chars: CHARS39, updatedAt: new Date(nå()).toISOString() };
  }

  // ── Min posisjon ───────────────────────────────────────────────────────────
  async function weatherHere(lat, lon, sel) {
    const la = Math.round(lat * 1000) / 1000, lo = Math.round(lon * 1000) / 1000;
    const navn = async () => {
      const s = await steder.nærmeste(la, lo).catch(() => null);
      if (s && s.kilde !== 'punkt' && s.navn) return s.navn;
      // «Her» lar appen slå opp navnet på enheten. Koordinater skal aldri lagres som GPS-navn.
      return kjentSted(la, lo) ?? 'Her';
    };
    const [w, name] = await Promise.all([weatherFull({ id: 'pos', name: 'Min posisjon', lat: la, lon: lo }), navn()]);
    const cur = w.current ?? {}, code = cur.code ?? 0;
    const dist = sel ? Math.round(km(la, lo, sel.lat, sel.lon) * 10) / 10 : null;
    return { label: 'MIN POSISJON', place: { name, lat: la, lon: lo }, now: { temp: cur.temp ?? null, text: cur.text ?? wmoText(code), code, icon: iconOf(code), isDay: cur.isDay !== false, wind: cur.wind ?? null },
      today: { hi: w.today?.hi ?? null, lo: w.today?.lo ?? null, precipProb: w.today?.precipProb ?? null }, sameAsSelected: dist != null && dist <= 2, distanceKm: dist,
      source: w.source ?? null, updatedAt: new Date(nå()).toISOString(), refreshAfterSec: 600 };
  }

  /**
   * Svarer på /api/weather/… og /api/me/layout. → { status, data } eller null (ikke en rute her).
   * les(): JSON-kroppen (app.js sjekker Content-Type og opprinnelse før dette).
   */
  async function rute(m, p, url, b, les) {
    const q = Object.fromEntries(url.searchParams);
    if (p === '/api/me/layout') {
      if (m === 'GET') return { data: kv.hent(b, 'me_layout', {}) ?? {} };
      if (m === 'PUT') {
        const k = await les();
        const ny = { ...(kv.hent(b, 'me_layout', {}) ?? {}) };
        for (const [n, v] of Object.entries(k).slice(0, 20)) { if (/^[\w-]{1,40}$/.test(n) && JSON.stringify(v ?? null).length <= 4000) ny[n] = v }
        if (JSON.stringify(ny).length > 32e3) throw new HttpFeil(413, 'For mye å lagre.');
        kv.sett(b, 'me_layout', ny);
        if (CHARS39.some(x => x.id === k.vaer_glimt_p)) kv.sett(b, 'vaer_glimt_p', k.vaer_glimt_p);
        return { data: ny };
      }
      return null;
    }
    if (!p.startsWith('/api/weather/')) return null;
    const r = p.slice('/api/weather'.length);
    if (r === '/full' && m === 'GET') {
      const pl = placeFor(b, q);
      const w = await weatherFull(pl, q.source === 'open-meteo' ? 'open-meteo' : 'met');
      const ski = await ski41(b);
      return { data: { ...w, place: { ...w.place, id: pl.id, name: pl.name, ...(pl.region ? { region: pl.region } : {}) }, ...(ski ? { ski } : {}) } };
    }
    if (r === '/compare' && m === 'GET') return { data: await weatherCompare(placeFor(b, q)) };
    if (r === '/places' && m === 'GET') {
      if (url.searchParams.has('q')) {
        try { return { data: await søk(q.q) } } catch (e) { throw new HttpFeil(502, 'Får ikke søkt nå. Prøv igjen.') }
      }
      return { data: placesOf(b) };
    }
    if (r === '/search' && m === 'GET') {
      try { return { data: (await søk(q.q)).map(x => ({ name: x.name, region: x.region, country: x.country, lat: x.lat, lon: x.lon })) } } catch (e) { throw new HttpFeil(502, 'Stedssøket svarte ikke.') }
    }
    if (r === '/places' && m === 'POST') {
      const k = await les();
      const name = String(k.name ?? '').trim().slice(0, 60), lat = coord(k.lat, 90), lon = coord(k.lon, 180);
      if (!name || lat == null || lon == null) throw new HttpFeil(400, 'Trenger navn, lat og lon.');
      const list = placesOf(b);
      if (list.length >= 20) throw new HttpFeil(400, 'Maks 20 steder.');
      if (list.find(x => Math.abs(x.lat - lat) < 0.01 && Math.abs(x.lon - lon) < 0.01)) return { data: list };
      seed(b);
      const s = await fullstendig({ navn: name, beskrivelse: String(k.region ?? '').trim().slice(0, 60), lat, lon });
      store.steder.lagre(b, s);
      return { status: 201, data: placesOf(b) };
    }
    let x;
    if ((x = /^\/places\/([^/]+)$/.exec(r)) && x[1] !== 'order' && m === 'DELETE') {
      let id; try { id = decodeURIComponent(x[1]) } catch (e) { throw new HttpFeil(400, 'Ugyldig id.') }
      seed(b);
      store.steder.slett(b, radId(id));
      store.steder.slett(b, id);
      return { data: placesOf(b) };
    }
    if (r === '/places/order' && m === 'PUT') {
      const k = await les();
      if (!Array.isArray(k.ids)) throw new HttpFeil(400, 'Trenger ids.');
      seed(b);
      const ider = k.ids.map(String).slice(0, 200).map(radId);
      const resten = store.steder.alle(b).map(s => s.id).filter(id => !ider.includes(id));
      store.steder.sorter(b, [...ider, ...resten]);
      return { data: placesOf(b) };
    }
    if (r === '/here' && m === 'GET') {
      const lat = coord(q.lat, 90), lon = coord(q.lon, 180);
      if (lat == null || lon == null) throw new HttpFeil(400, 'Mangler gyldig posisjon (lat, lon).');
      const sl = coord(q.selLat, 90), sn = coord(q.selLon, 180);
      return { data: await weatherHere(lat, lon, sl != null && sn != null ? { lat: sl, lon: sn } : null) };
    }
    if (r === '/layout' && m === 'GET') return { data: layoutOut(b) };
    if (r === '/layout' && m === 'PUT') {
      const k = await les();
      const cur = kv.hent(b, 'vaer_layout', {}) ?? {};
      const list = v => (Array.isArray(v) ? [...new Set(v.map(String))].filter(y => VAER_CARDS.includes(y)) : null);
      if ('order' in k && !list(k.order)) throw new HttpFeil(400, 'order må være en liste med kort.');
      if ('ski' in k && typeof k.ski !== 'boolean') throw new HttpFeil(400, 'ski må være true eller false.');
      if ('glimt' in k && !['top', 'bottom'].includes(k.glimt)) throw new HttpFeil(400, 'glimt må være top eller bottom.');
      kv.sett(b, 'vaer_layout', { ...cur, ...('order' in k ? { order: list(k.order) } : {}), ...('hidden' in k ? { hidden: list(k.hidden) ?? [] } : {}), ...('ski' in k ? { ski: k.ski } : {}),
        ...('glimt' in k ? { glimt: k.glimt } : {}), ...(k.reset ? { order: VAER_CARDS, hidden: [], glimt: 'bottom' } : {}) });
      return { data: layoutOut(b) };
    }
    if (r === '/ski' && m === 'GET') {
      let s;
      try { s = await skiData() } catch (e) { throw new HttpFeil(502, 'Skiføret er ikke tilgjengelig nå. Prøv igjen senere.') }
      return { data: { place: { name: NORDMARKA.name, lat: NORDMARKA.lat, lon: NORDMARKA.lon, url: NORDMARKA.url }, snowCm: s.snowCm, newCm: s.newCm, tempC: s.tempC,
        humidity: s.humidity, thaw: s.thawC > 0.5, has: s.snowCm >= 15, source: 'Open-Meteo' } };
    }
    if (r === '/week-summary' && m === 'GET') return { data: await weekSummary(b, q) };
    if (r === '/week-summary' && m === 'PUT') {
      const k = await les();
      const ch = CHAR_ALIAS[k.char] ?? k.char;
      if (!CHARS39.some(y => y.id === ch)) throw new HttpFeil(400, 'char må være sky, ugle eller spire.');
      kv.sett(b, 'vaer_glimt_p', ch);
      return { data: { char: ch } };
    }
    return null;
  }

  return { rute, weatherFull, weatherCompare, placesOf, weekSummary, ski41 };
}

module.exports = { solHøyde, kjentSted,
  lagVaerappen, buildFull, buildCompare, buildPentCompare, buildDetail, buildSunMoon, metToRaw, metToWmo, mergeRaw, mockRaw, mockEcmwf,
  falskOpenMeteo, summarize, iNorden, moonOf, iconOf, wmoText, weatherKindOf, sunTime, osloNowLocal, PLACES, DEFAULT_PLACES, VAER_CARDS,
};
