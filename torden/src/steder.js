// Skjold Torden · steder: søk, nærmeste sted og høyde over havet.
//   Kartverket stedsnavn (api.kartverket.no/stedsnavn/v1, CC BY 4.0)  søk i Norge og nærmeste stedsnavn
//   Kartverket høydedata (ws.geonorge.no/hoydedata/v1)                høyde over havet i Norge
//   Nominatim (nominatim.openstreetmap.org, ODbL)                      søk i utlandet
// Nominatim-reglene: høyst ett kall i sekundet, ingen søk mens man skriver (bare når brukeren ber om det), og cache.
'use strict';
const { rund4 } = require('./hent');

const KV = 'https://api.kartverket.no/stedsnavn/v1';
const HOYDE = 'https://ws.geonorge.no/hoydedata/v1';
const NOM = 'https://nominatim.openstreetmap.org';

const stedId = (lat, lon) => `${rund4(lat).toFixed(4)},${rund4(lon).toFixed(4)}`;
const TYPE = { By: 'By', Tettsted: 'Tettsted', Bydel: 'Bydel', Grend: 'Grend', Gard: 'Gård', Fjell: 'Fjell', Topp: 'Fjelltopp', Vann: 'Vann', Innsjø: 'Innsjø',
  Adressenavn: 'Vei', Veg: 'Vei', Øy: 'Øy', Holme: 'Holme', Dal: 'Dal', Kommune: 'Kommune', Fylke: 'Fylke' };

/** Ett treff fra Kartverket (søk eller punkt) som sted. */
function fraKartverket(n) {
  const navn = n.skrivemåte || (n.stedsnavn && n.stedsnavn[0] && n.stedsnavn[0].skrivemåte) || '';
  const r = n.representasjonspunkt || {};
  const lat = r.nord, lon = r['øst'] ?? r.ost;
  if (!navn || typeof lat !== 'number' || typeof lon !== 'number') return null;
  const kommune = (n.kommuner && n.kommuner[0] && n.kommuner[0].kommunenavn) || '';
  const fylke = (n.fylker && n.fylker[0] && n.fylker[0].fylkesnavn) || '';
  const type = TYPE[n.navneobjekttype] || n.navneobjekttype || 'Sted';
  const beskrivelse = [type + (kommune && kommune !== navn ? ' i ' + kommune : ''), fylke && fylke !== kommune ? fylke : '', 'Norge'].filter(Boolean).join(', ');
  return { id: stedId(lat, lon), navn, beskrivelse, land: 'NO', lat: rund4(lat), lon: rund4(lon), tz: 'Europe/Oslo', kilde: 'kartverket', avstand: n.meterFraPunkt ?? null };
}

/** Ett treff fra Nominatim som sted. */
function fraNominatim(x) {
  const lat = Number(x.lat), lon = Number(x.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const a = x.address || {};
  const navn = x.name || String(x.display_name || '').split(',')[0];
  const sted = a.city || a.town || a.village || a.municipality || a.county || '';
  const beskrivelse = [sted && sted !== navn ? sted : '', a.state && a.state !== sted ? a.state : '', a.country || ''].filter(Boolean).join(', ');
  return { id: stedId(lat, lon), navn, beskrivelse, land: String(a.country_code || '').toUpperCase(), lat: rund4(lat), lon: rund4(lon), tz: null, kilde: 'nominatim' };
}

function lagSteder({ henter, nå = Date.now }) {
  let sisteNominatim = 0;
  const j = (url, o) => henter.json(url, o).then(r => r.data);
  return {
    /** Søk i Norge (Kartverket). Prefikssøk med «*», slik at «Lilleh» finner Lillehammer. */
    async søk(q) {
      const s = String(q || '').trim().slice(0, 80);
      if (s.length < 2) return [];
      const d = await j(`${KV}/navn?sok=${encodeURIComponent(s + '*')}&fuzzy=true&utkoordsys=4258&treffPerSide=15&side=1`, { kilde: 'Kartverket', standardMs: 7 * 864e5 });
      const sett = new Set();
      return (d.navn || []).map(fraKartverket).filter(x => x && !sett.has(x.navn + x.beskrivelse) && sett.add(x.navn + x.beskrivelse)).slice(0, 10);
    },
    /** Søk i hele verden (Nominatim). Kalles bare når brukeren ber om det, høyst én gang i sekundet. */
    async søkVerden(q) {
      const s = String(q || '').trim().slice(0, 120);
      if (s.length < 2) return [];
      const vent = sisteNominatim + 1100 - nå();
      if (vent > 0) await new Promise(r => setTimeout(r, vent));
      sisteNominatim = nå();
      const d = await j(`${NOM}/search?q=${encodeURIComponent(s)}&format=jsonv2&limit=8&addressdetails=1&accept-language=nb`, { kilde: 'Nominatim', standardMs: 7 * 864e5 });
      return (Array.isArray(d) ? d : []).map(fraNominatim).filter(Boolean);
    },
    /** Nærmeste stedsnavn til et punkt i Norge (Kartverket). Utenfor Norge: et sted med bare koordinatene. */
    async nærmeste(lat, lon) {
      try {
        const d = await j(`${KV}/punkt?nord=${rund4(lat)}&ost=${rund4(lon)}&koordsys=4258&radius=2000&utkoordsys=4258&treffPerSide=10&side=1`, { kilde: 'Kartverket', standardMs: 30 * 864e5 });
        const liste = (d.navn || []).map(fraKartverket).filter(Boolean).sort((a, b) => (a.avstand ?? 1e9) - (b.avstand ?? 1e9));
        if (liste[0]) return { ...liste[0], id: stedId(lat, lon), lat: rund4(lat), lon: rund4(lon) };
      } catch (e) { /* utenfor Norge eller ingen kontakt */ }
      return { id: stedId(lat, lon), navn: `${rund4(lat).toFixed(2)}° N, ${rund4(lon).toFixed(2)}° Ø`, beskrivelse: '', land: '', lat: rund4(lat), lon: rund4(lon), tz: null, kilde: 'punkt' };
    },
    /** Høyde over havet fra Kartverket (bare i Norge). null når den ikke finnes. */
    async høyde(lat, lon) {
      try {
        const d = await j(`${HOYDE}/punkt?nord=${rund4(lat)}&ost=${rund4(lon)}&koordsys=4258&geojson=false`, { kilde: 'Kartverket', standardMs: 365 * 864e5 });
        const z = d && d.punkter && d.punkter[0] && d.punkter[0].z;
        return typeof z === 'number' && z > -500 ? Math.round(z) : null;
      } catch (e) { return null }
    },
  };
}

/** Et sted fra appen, renset (koordinatene med fire desimaler). */
function rensSted(s) {
  const lat = Number(s && s.lat), lon = Number(s && s.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { id: stedId(lat, lon), navn: String(s.navn || '').trim().slice(0, 80) || stedId(lat, lon), beskrivelse: String(s.beskrivelse || '').slice(0, 200),
    land: String(s.land || '').slice(0, 4), lat: rund4(lat), lon: rund4(lon), hoyde: Number.isFinite(Number(s.hoyde)) && s.hoyde !== null ? Math.round(Number(s.hoyde)) : null,
    tz: typeof s.tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(s.tz) ? s.tz : null };
}

module.exports = { lagSteder, fraKartverket, fraNominatim, stedId, rensSted };
