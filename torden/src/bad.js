// Skjold Torden · badetemperatur: vanntemperaturen nær et sted.
//
//   MET Norway Oceanforecast (api.met.no, CC BY 4.0)    sjøtemperatur langs kysten i Norden, varsel time for time.
//                                                       Finner selv nærmeste punkt i sjøen.
//   MET Norway Havvarsel (havvarsel-frost.met.no, CC BY 4.0)  målt badetemperatur på badeplasser, også i innsjøer.
//                                                       Valgfri: svarer den ikke, vises bare sjøen.
//   Open-Meteo Marine (open-meteo.com, CC BY 4.0)       sjøtemperatur i resten av verden.
//
// Svaret: { sjo: { temp, tid, lat, lon, kilde, neste: [{ tid, temp }] } | null,
//           badeplasser: [{ navn, temp, tid, lat, lon, km }], kreditering }
'use strict';
const { rund4 } = require('./hent');

const MET = 'https://api.met.no/weatherapi';
const HAVVARSEL = 'https://havvarsel-frost.met.no/api/v1/obs/badevann/get?time=latest&incobs=true';
const OM_MARINE = 'https://marine-api.open-meteo.com/v1/marine';

/** Avstand i km mellom to punkter. */
function km(a, b, c, d) {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

const tall = v => { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v); return Number.isFinite(n) ? n : null };

/** Sjøtemperaturen fra Oceanforecast. null når MET ikke har sjø i nærheten. */
function tolkHav(d, nå) {
  const ts = d?.properties?.timeseries ?? [];
  const [lon, lat] = d?.geometry?.coordinates ?? [];
  const rader = ts.map(t => ({ tid: Date.parse(t.time), temp: tall(t.data?.instant?.details?.sea_water_temperature) }))
    .filter(r => Number.isFinite(r.tid) && r.temp !== null);
  if (!rader.length) return null;
  const naa = rader.filter(r => r.tid <= nå).pop() ?? rader[0];
  return { temp: Math.round(naa.temp * 10) / 10, tid: naa.tid, lat: tall(lat), lon: tall(lon), kilde: 'MET Norway',
    neste: rader.filter(r => r.tid >= naa.tid).slice(0, 48).map(r => ({ tid: r.tid, temp: Math.round(r.temp * 10) / 10 })) };
}

/** Sjøtemperaturen fra Open-Meteo Marine (time for time). null over land. */
function tolkMarine(d, nå) {
  const H = d?.hourly ?? {};
  const rader = (H.time ?? []).map((t, i) => ({ tid: Date.parse(t + 'Z') - (Number(d.utc_offset_seconds) || 0) * 1000, temp: tall(H.sea_surface_temperature?.[i]) }))
    .filter(r => Number.isFinite(r.tid) && r.temp !== null);
  // Over land svarer Open-Meteo med 0 °C i alle timene (eller en høy rute). Det er ikke sjø.
  if (!rader.length || rader.every(r => r.temp === 0) || (tall(d.elevation) ?? 0) > 100) return null;
  const naa = rader.filter(r => r.tid <= nå).pop() ?? rader[0];
  return { temp: Math.round(naa.temp * 10) / 10, tid: naa.tid, lat: tall(d.latitude), lon: tall(d.longitude), kilde: 'Open-Meteo',
    neste: rader.filter(r => r.tid >= naa.tid).slice(0, 48).map(r => ({ tid: r.tid, temp: Math.round(r.temp * 10) / 10 })) };
}

/** Badeplassene fra Havvarsel. Leser forsiktig, så et endret svar gir en tom liste i stedet for feil. */
function tolkBadeplasser(d) {
  const serier = d?.data?.tseries ?? d?.tseries ?? [];
  const ut = [];
  for (const s of Array.isArray(serier) ? serier : []) {
    const h = s?.header ?? {};
    const navn = String(h.extra?.name ?? h.id?.name ?? h.extra?.navn ?? '').trim();
    const pos = h.extra?.pos ?? h.pos ?? {};
    const lat = tall(pos.lat), lon = tall(pos.lon);
    const obs = Array.isArray(s?.observations) ? s.observations : [];
    const siste = obs[obs.length - 1];
    const temp = tall(siste?.body?.value ?? siste?.value);
    const tid = Date.parse(siste?.time ?? '');
    if (!navn || lat === null || lon === null || temp === null || temp < -2 || temp > 40) continue;
    ut.push({ navn: navn.slice(0, 80), temp: Math.round(temp * 10) / 10, tid: Number.isFinite(tid) ? tid : null, lat: rund4(lat), lon: rund4(lon) });
  }
  return ut;
}

function lagBad({ henter, log = () => {}, nå = Date.now }) {
  const j = (url, o) => henter.json(url, o).then(r => r.data);

  /** Vanntemperaturen nær et punkt: sjøen (MET, ellers Open-Meteo) og badeplasser innen 25 km (Havvarsel). */
  async function vann(lat, lon) {
    const t = nå();
    const [hav, plasser] = await Promise.allSettled([
      j(`${MET}/oceanforecast/2.0/complete?lat=${rund4(lat)}&lon=${rund4(lon)}`, { kilde: 'MET Norway', standardMs: 60 * 60e3 }),
      j(HAVVARSEL, { kilde: 'MET Norway Havvarsel', standardMs: 30 * 60e3, tidMs: 3500 }),
    ]);
    if (hav.status === 'rejected') log('Bad: Oceanforecast: ' + hav.reason?.message);
    if (plasser.status === 'rejected') log('Bad: Havvarsel: ' + plasser.reason?.message);
    let sjo = hav.status === 'fulfilled' ? tolkHav(hav.value, t) : null;
    if (!sjo) {
      try {
        const d = await j(`${OM_MARINE}?latitude=${rund4(lat)}&longitude=${rund4(lon)}&hourly=sea_surface_temperature&forecast_days=3&timezone=auto`,
          { kilde: 'Open-Meteo', standardMs: 60 * 60e3 });
        sjo = tolkMarine(d, t);
      } catch (e) { log('Bad: Open-Meteo Marine: ' + e.message) }
    }
    // Sjøpunktet kan ligge langt unna (et sted inne i landet). Over 30 km er det ikke sjøen ved stedet.
    if (sjo && sjo.lat !== null && sjo.lon !== null) {
      sjo.km = Math.round(km(lat, lon, sjo.lat, sjo.lon) * 10) / 10;
      if (sjo.km > 30) sjo = null;
    }
    // Målinger eldre enn tre døgn er ikke dagens badetemperatur.
    const badeplasser = (plasser.status === 'fulfilled' ? tolkBadeplasser(plasser.value) : [])
      .filter(b => b.tid === null || t - b.tid < 3 * 864e5)
      .map(b => ({ ...b, km: Math.round(km(lat, lon, b.lat, b.lon) * 10) / 10 }))
      .filter(b => b.km <= 25).sort((a, b) => a.km - b.km).slice(0, 6);
    const kilder = new Set([sjo?.kilde, badeplasser.length ? 'MET Norway Havvarsel' : null].filter(Boolean));
    return { lat: rund4(lat), lon: rund4(lon), sjo, badeplasser,
      kreditering: kilder.size ? `Data fra ${[...kilder].join(' og ')} (CC BY 4.0)` : '' };
  }

  return { vann };
}

module.exports = { lagBad, tolkHav, tolkMarine, tolkBadeplasser };
