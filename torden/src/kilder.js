// Skjold Torden · kildene. Alle henter gjennom henteren (src/hent.js): cache etter Expires, If-Modified-Since,
// User-Agent med lenke til repoet og høyst fire desimaler.
//
//   MET Norway (api.met.no, CC BY 4.0)   Locationforecast, Nowcast, Sunrise, MetAlerts, Airqualityforecast, Subseasonal
//   MET Norway Frost (frost.met.no)      observasjoner, bare med FROST_CLIENT_ID
//   Open-Meteo (open-meteo.com, CC BY 4.0)  modellene ECMWF, DWD ICON og NOAA GFS til sammenligningen, ensemblet til
//                                        21 dager der MET Subseasonal ikke svarer, tidssonen for steder i utlandet og
//                                        punktene til temperaturkartet
//   NOAA SWPC (swpc.noaa.gov, fritt)     Kp-varselet til nordlys
//   StormGeo                             av, til det finnes en avtale (STORMGEO_URL og STORMGEO_NOKKEL)
'use strict';
const { rund4, KildeFeil } = require('./hent');
const met = require('./met');
const { offsetTekst, lokal } = require('./tid');

const MET = 'https://api.met.no/weatherapi';
const OM = 'https://api.open-meteo.com/v1';
const OM_ENS = 'https://ensemble-api.open-meteo.com/v1';
const FROST = 'https://frost.met.no';
const NOAA_KP = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';

const KREDITERING = {
  met: { tekst: 'Data fra MET Norway', lisens: 'CC BY 4.0', lenke: 'https://api.met.no/' },
  frost: { tekst: 'Observasjoner fra MET Norway (Frost)', lisens: 'CC BY 4.0', lenke: 'https://frost.met.no/' },
  openmeteo: { tekst: 'Modelldata fra Open-Meteo', lisens: 'CC BY 4.0', lenke: 'https://open-meteo.com/' },
  noaa: { tekst: 'Kp-varsel fra NOAA SWPC', lisens: 'Fritt (amerikanske myndigheter)', lenke: 'https://www.swpc.noaa.gov/' },
  kartverket: { tekst: 'Stedsnavn og høyde fra Kartverket', lisens: 'CC BY 4.0', lenke: 'https://www.kartverket.no/' },
  osm: { tekst: '© OpenStreetMap-bidragsytere', lisens: 'ODbL', lenke: 'https://www.openstreetmap.org/copyright' },
};

// Modellene i Open-Meteo som sammenlignes med MET. Alle tre kommer i samme kall.
const MODELLER = [
  { id: 'ecmwf', navn: 'ECMWF', om: 'ECMWF IFS (Europa), via Open-Meteo', modell: 'ecmwf_ifs025' },
  { id: 'icon', navn: 'DWD ICON', om: 'ICON fra Deutscher Wetterdienst, via Open-Meteo', modell: 'icon_seamless' },
  { id: 'gfs', navn: 'NOAA GFS', om: 'GFS fra NOAA (USA), via Open-Meteo', modell: 'gfs_seamless' },
];

function lagKilder({ henter, env = process.env, log = () => {} }) {
  const p = (lat, lon) => `lat=${rund4(lat)}&lon=${rund4(lon)}`;
  const j = (url, o = {}) => henter.json(url, o).then(r => r.data);

  // ── MET ────────────────────────────────────────────────────────────────────
  const varsel = async (lat, lon) => met.tolkVarsel(await j(`${MET}/locationforecast/2.0/complete?${p(lat, lon)}`, { kilde: 'MET Norway' }));
  const nowcast = async (lat, lon, nå = Date.now()) => met.tolkNowcast(await j(`${MET}/nowcast/2.0/complete?${p(lat, lon)}`, { kilde: 'MET Norway', standardMs: 5 * 60e3 }), nå);
  const sol = async (lat, lon, { tz = 'Europe/Oslo', nå = Date.now() } = {}) =>
    met.tolkSol(await j(`${MET}/sunrise/3.0/sun?${p(lat, lon)}&date=${lokal(nå, tz).dato}&offset=${encodeURIComponent(offsetTekst(nå, tz))}`, { kilde: 'MET Norway', standardMs: 6 * 3600e3 }));
  async function farevarsler(lat, lon) {
    const svar = await henter.json(`${MET}/metalerts/2.0/current.json?${p(lat, lon)}&lang=no`, { kilde: 'MET Norway', standardMs: 5 * 60e3 });
    if (!Array.isArray(svar.data?.features)) throw new Error('Ugyldig svar fra MetAlerts.');
    return { farevarsler: met.tolkFarevarsler(svar.data), farestatus: svar.gammel ? 'gammel' : 'ok', fareHentet: svar.hentet };
  }
  /** 21 dager fra MET (Subseasonal). Oppdateres sjelden, så svaret kan gjenbrukes lenge. */
  const langtid = async (lat, lon) => met.tolkLangtid(await j(`${MET}/subseasonal/1.0/complete?${p(lat, lon)}`, { kilde: 'MET Norway', standardMs: 3 * 3600e3, tidMs: 20000 }));
  const luft = async (lat, lon, nå = Date.now()) => met.tolkLuft(await j(`${MET}/airqualityforecast/0.1/?${p(lat, lon)}`, { kilde: 'MET Norway', standardMs: 30 * 60e3 }), nå);

  // ── Open-Meteo ─────────────────────────────────────────────────────────────
  const omP = (lat, lon) => `latitude=${rund4(lat)}&longitude=${rund4(lon)}`;
  /** CAMS-prognose fra Open-Meteo. Null betyr manglende dekning, ikke null pollen. */
  async function pollen(lat, lon) {
    const arter = ['grass', 'alder', 'birch', 'olive', 'mugwort', 'ragweed'];
    const felt = arter.map(a => a + '_pollen').join(',');
    const svar = await henter.json(`https://air-quality-api.open-meteo.com/v1/air-quality?${omP(lat, lon)}&domains=cams_europe&current=${felt}&timeformat=unixtime`,
      { kilde: 'Open-Meteo CAMS', standardMs: 60 * 60e3 });
    const c = svar.data?.current;
    const pollen = Object.fromEntries(arter.map(a => {
      const v = c?.[a + '_pollen'];
      return [a, typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null];
    }));
    return { pollen: Object.values(pollen).some(v => v !== null) ? pollen : null,
      tid: typeof c?.time === 'number' ? c.time * 1000 : null, gammel: !!svar.gammel, kreditering: ['openmeteo'] };
  }
  async function modeller(lat, lon) {
    const url = `${OM}/forecast?${omP(lat, lon)}&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
      `&models=${MODELLER.map(m => m.modell).join(',')}&wind_speed_unit=ms&timeformat=unixtime&forecast_days=4&past_hours=1`;
    const d = await j(url, { kilde: 'Open-Meteo', standardMs: 30 * 60e3 });
    return Object.fromEntries(MODELLER.map(m => [m.id, tolkOpenMeteo(d, m.modell)]));
  }
  /**
   * Timeverdier fra Open-Meteo (beste modell) for værsiden: sju dager bakover (i går og forrige uke) og åtte framover.
   * Fyller det MET ikke har: passerte timer, sikt, soltimer og timene etter at MET går over til 6-timers steg.
   */
  async function fyll(lat, lon) {
    const url = `${OM}/forecast?${omP(lat, lon)}&hourly=${FYLL_FELT.join(',')}&wind_speed_unit=ms&timeformat=unixtime&past_days=7&forecast_days=8`;
    return tolkTimer(await j(url, { kilde: 'Open-Meteo', standardMs: 30 * 60e3 }));
  }
  /** ECMWF IFS (0,25°) fra Open-Meteo, åtte dager time for time, til «MET mot ECMWF». */
  async function ecmwf(lat, lon) {
    const url = `${OM}/forecast?${omP(lat, lon)}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m&models=ecmwf_ifs025&wind_speed_unit=ms&timeformat=unixtime&forecast_days=8`;
    return tolkTimer(await j(url, { kilde: 'Open-Meteo', standardMs: 30 * 60e3 }), 'ecmwf_ifs025');
  }
  const ensemble = async (lat, lon) => j(`${OM_ENS}/ensemble?${omP(lat, lon)}&hourly=temperature_2m,precipitation&models=gfs05&forecast_days=35&timeformat=unixtime`,
    { kilde: 'Open-Meteo', standardMs: 3 * 3600e3, tidMs: 20000 });
  async function tidssone(lat, lon) {
    // Norge (med Svalbard) har alltid Europe/Oslo. Ellers spør vi Open-Meteo (timezone=auto).
    if (lat >= 57.8 && lat <= 81 && lon >= 4 && lon <= 31.5 && !(lat < 69 && lon > 25 && lat > 60) && !(lat < 63.5 && lon > 12.7)) return 'Europe/Oslo';
    try { return (await j(`${OM}/forecast?${omP(lat, lon)}&current=temperature_2m&timezone=auto&forecast_days=1`, { kilde: 'Open-Meteo', standardMs: 30 * 864e5 })).timezone || 'Europe/Oslo' }
    catch (e) { return 'Europe/Oslo' }
  }
  /** Temperaturen nå i et rutenett (n × n punkter) rundt et sted. Ett kall til Open-Meteo for alle punktene. */
  async function kartpunkter({ nord, sør, øst, vest, n = 7, timer = 0 }) {
    const lat = [], lon = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      lat.push(Math.round((sør + ((nord - sør) * i) / (n - 1)) * 100) / 100);
      lon.push(Math.round((vest + ((øst - vest) * k) / (n - 1)) * 100) / 100);
    }
    // Værlagene i kartet: temperatur, nedbør (siste time), vind (m/s) med retning og skydekke.
    // Med timer (1–12) kommer også de neste timene per punkt (tidslinja i værkartet i appen), i samme kall.
    const felt = 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover';
    const t = Math.max(0, Math.min(12, Math.floor(Number(timer) || 0)));
    const timeledd = t ? `&hourly=${felt}&forecast_hours=${t + 1}` : '';
    const d = await j(`${OM}/forecast?latitude=${lat.join(',')}&longitude=${lon.join(',')}&current=${felt}${timeledd}&wind_speed_unit=ms&timeformat=unixtime`, { kilde: 'Open-Meteo', standardMs: 30 * 60e3 });
    const liste = Array.isArray(d) ? d : [d];
    const tall = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const timerFor = x => {
      const h = (x && x.hourly) || {};
      return (h.time || []).map((s, i) => ({ tid: s * 1000, temp: tall(h.temperature_2m?.[i]), nedbør: tall(h.precipitation?.[i]), vind: tall(h.wind_speed_10m?.[i]),
        retning: tall(h.wind_direction_10m?.[i]), sky: tall(h.cloud_cover?.[i]) }));
    };
    return liste.map((x, i) => {
      const c = (x && x.current) || {};
      const p = { lat: lat[i], lon: lon[i], temp: tall(c.temperature_2m), nedbør: tall(c.precipitation), vind: tall(c.wind_speed_10m), retning: tall(c.wind_direction_10m), sky: tall(c.cloud_cover) };
      return t ? { ...p, timer: timerFor(x) } : p;
    }).filter(x => typeof x.temp === 'number');
  }

  // ── Frost (observasjoner) ──────────────────────────────────────────────────
  const frostId = () => String(env.FROST_CLIENT_ID || '').trim();
  const frostHoder = () => ({ Authorization: 'Basic ' + Buffer.from(frostId() + ':').toString('base64') });
  async function observasjoner(lat, lon, nå = Date.now()) {
    if (!frostId()) return null;
    const s = await j(`${FROST}/sources/v0.jsonld?types=SensorSystem&elements=air_temperature&geometry=${encodeURIComponent(`nearest(POINT(${rund4(lon)} ${rund4(lat)}))`)}&nearestmaxcount=1`,
      { hoder: frostHoder(), kilde: 'Frost', standardMs: 7 * 864e5 });
    const st = (s.data || [])[0];
    if (!st) return null;
    const time = Math.floor(nå / 3600e3) * 3600e3;
    const fra = new Date(time - 24 * 3600e3).toISOString().slice(0, 13) + ':00:00Z', til = new Date(time + 3600e3).toISOString().slice(0, 13) + ':00:00Z';
    const o = await j(`${FROST}/observations/v0.jsonld?sources=${encodeURIComponent(st.id)}&referencetime=${fra}/${til}&elements=${encodeURIComponent('air_temperature,sum(precipitation_amount PT1H),wind_speed')}`,
      { hoder: frostHoder(), kilde: 'Frost', standardMs: 10 * 60e3 });
    return tolkFrost(st, o);
  }

  // ── NOAA SWPC (Kp) ─────────────────────────────────────────────────────────
  const kp = async () => tolkKp(await j(NOAA_KP, { kilde: 'NOAA SWPC', standardMs: 3 * 3600e3 }));

  // ── StormGeo (av som standard) ─────────────────────────────────────────────
  const storm = {
    id: 'storm', navn: 'Storm (StormGeo)', krever: 'Krever avtale med StormGeo',
    aktiv: () => !!(String(env.STORMGEO_URL || '').trim() && String(env.STORMGEO_NOKKEL || '').trim()),
    /**
     * Grensesnittet for Storm. StormGeo har ikke noe åpent API, og storm.no skal ikke skrapes.
     * Med en avtale settes STORMGEO_URL og STORMGEO_NOKKEL, og svaret tilpasses formatet under (docs/KONTRAKT.md):
     *   GET {STORMGEO_URL}?lat=..&lon=..  med  Authorization: Bearer {STORMGEO_NOKKEL}
     *   → { tider: [{ tid: ISO-tid, temp, nedbør (mm siste time), vind, kast, retning }] }
     */
    async serie(lat, lon) {
      if (!storm.aktiv()) throw new KildeFeil(storm.krever + '.', { status: 501, kilde: 'StormGeo' });
      const u = String(env.STORMGEO_URL).trim();
      const d = await j(`${u}${u.includes('?') ? '&' : '?'}${p(lat, lon)}`, { hoder: { Authorization: 'Bearer ' + String(env.STORMGEO_NOKKEL).trim() }, kilde: 'StormGeo', standardMs: 30 * 60e3 });
      return (d.tider || []).map(x => ({ tid: Date.parse(x.tid), temp: x.temp ?? null, nedbør: x.nedbør ?? x.nedbor ?? null, vind: x.vind ?? null, kast: x.kast ?? null, retning: x.retning ?? null }))
        .filter(x => Number.isFinite(x.tid));
    },
  };

  return { varsel, nowcast, sol, farevarsler, luft, pollen, langtid, modeller, fyll, ecmwf, ensemble, tidssone, kartpunkter, observasjoner, kp, storm,
    frostAktiv: () => !!frostId(), MODELLER, KREDITERING };
}

/** Open-Meteo med flere modeller: feltene heter f.eks. temperature_2m_ecmwf_ifs025. */
function tolkOpenMeteo(d, modell) {
  const h = (d && d.hourly) || {};
  const f = n => h[`${n}_${modell}`] || h[n] || [];
  const t = f('temperature_2m'), ned = f('precipitation'), v = f('wind_speed_10m'), k = f('wind_gusts_10m'), r = f('wind_direction_10m');
  const tall = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return (h.time || []).map((s, i) => ({ tid: s * 1000, temp: tall(t[i]), nedbør: tall(ned[i]), vind: tall(v[i]), kast: tall(k[i]), retning: tall(r[i]) }))
    .filter(x => x.temp !== null);
}

// Feltene værsiden henter fra Open-Meteo, og navnene de får hos oss.
const FYLL_FELT = ['temperature_2m', 'apparent_temperature', 'precipitation', 'precipitation_probability', 'weather_code', 'wind_speed_10m', 'wind_gusts_10m',
  'wind_direction_10m', 'relative_humidity_2m', 'pressure_msl', 'visibility', 'uv_index', 'sunshine_duration'];
const NAVN = { temperature_2m: 'temp', apparent_temperature: 'følesSom', precipitation: 'nedbør', precipitation_probability: 'sjanse', weather_code: 'kode',
  wind_speed_10m: 'vind', wind_gusts_10m: 'kast', wind_direction_10m: 'retning', relative_humidity_2m: 'fukt', pressure_msl: 'trykk', visibility: 'sikt',
  uv_index: 'uv', sunshine_duration: 'sol' };

/** Open-Meteo time for time → [{ tid, temp, følesSom, nedbør, sjanse, kode, vind, kast, retning, fukt, trykk, sikt (m), uv, sol (sekunder) }]. */
function tolkTimer(d, modell = null) {
  const h = (d && d.hourly) || {};
  const tall = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const felt = Object.keys(NAVN).filter(n => h[n] || (modell && h[`${n}_${modell}`]));
  return (h.time || []).map((s, i) => {
    const x = { tid: s * 1000 };
    for (const n of felt) x[NAVN[n]] = tall((h[n] || h[`${n}_${modell}`])[i]);
    return x;
  }).filter(x => x.temp !== null && x.temp !== undefined);
}

/** MET-varselet som tidsserie til sammenligningen (bare timeverdiene). */
function metSerie(varsel) {
  return varsel.tider.filter(t => t.t1).map(t => ({ tid: t.tid, temp: t.temp, nedbør: t.t1.nedbør, vind: t.vind, kast: t.kast, retning: t.retning }));
}

/** Frost: stasjonen og målingene time for time. */
function tolkFrost(st, o) {
  const per = new Map();
  for (const rad of (o && o.data) || []) {
    const t = Date.parse(rad.referenceTime);
    if (!Number.isFinite(t)) continue;
    const x = per.get(t) || { tid: t, temp: null, nedbør: null, vind: null };
    for (const m of rad.observations || []) {
      if (m.elementId === 'air_temperature') x.temp = m.value;
      else if (/^sum\(precipitation_amount PT1H\)$/.test(m.elementId)) x.nedbør = m.value;
      else if (m.elementId === 'wind_speed') x.vind = m.value;
    }
    per.set(t, x);
  }
  const g = st.geometry && st.geometry.coordinates;
  return { stasjon: { id: st.id, navn: st.shortName || st.name || st.id, moh: st.masl ?? null, avstandKm: typeof st.distance === 'number' ? Math.round(st.distance * 10) / 10 : null,
    lon: g ? g[0] : null, lat: g ? g[1] : null }, punkter: [...per.values()].sort((a, b) => a.tid - b.tid) };
}

/** NOAA Kp-varselet. Gammelt format: tabell med overskrift; nytt: liste med objekter. */
function tolkKp(d) {
  const rader = Array.isArray(d) ? d : [];
  let liste;
  if (Array.isArray(rader[0])) {
    const [hode, ...resten] = rader;
    const i = n => hode.indexOf(n);
    liste = resten.map(r => ({ time_tag: r[i('time_tag')], kp: r[i('kp')], observed: r[i('observed')] }));
  } else liste = rader;
  return liste.map(r => ({ tid: Date.parse(String(r.time_tag || '').replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(String(r.time_tag)) ? '' : 'Z')), kp: Number(r.kp), type: r.observed || '' }))
    .filter(r => Number.isFinite(r.tid) && Number.isFinite(r.kp));
}

module.exports = { lagKilder, tolkOpenMeteo, tolkTimer, metSerie, tolkFrost, tolkKp, KREDITERING, MODELLER };
