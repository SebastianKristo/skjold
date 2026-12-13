// Andre forhold: Kp fra NOAA, nordlys, observasjoner (Frost) og Open-Meteo. Fiktive data, ingen nettkall.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tolkKp, tolkFrost, tolkOpenMeteo, metSerie } = require('../src/kilder');
const { nordlys, kpKrav, solhøyde } = require('../src/nordlys');
const { fraKartverket, fraNominatim, rensSted, stedId } = require('../src/steder');

test('NOAA Kp: både tabellformatet og objektformatet', () => {
  const a = tolkKp([['time_tag', 'kp', 'observed', 'noaa_scale'], ['2026-12-14 18:00:00', '3.67', 'predicted', null], ['ugyldig', 'x', '', null]]);
  assert.deepEqual(a, [{ tid: Date.parse('2026-12-14T18:00:00Z'), kp: 3.67, type: 'predicted' }]);
  const b = tolkKp([{ time_tag: '2026-12-14T21:00:00', kp: 5, observed: 'predicted' }]);
  assert.equal(b[0].tid, Date.parse('2026-12-14T21:00:00Z'));
  assert.deepEqual(tolkKp({}), []);
});

test('nordlys: krav etter breddegrad, mørke og skydekke', () => {
  assert.ok(kpKrav(69.65) < 1);
  assert.ok(kpKrav(59.91) > 3.5 && kpKrav(59.91) < 4.5);
  assert.ok(solhøyde(Date.parse('2026-12-14T23:00:00Z'), 69.65, 18.96) < -6, 'natt i Tromsø');
  assert.ok(solhøyde(Date.parse('2026-06-21T11:00:00Z'), 59.91, 10.75) > 50, 'midt på dagen i juni i Oslo');
  const t = Date.parse('2026-12-14T21:00:00Z');
  const klart = nordlys({ kp: [{ tid: t, kp: 4 }], skydekke: [{ tid: t, sky: 10 }], lat: 69.65, lon: 18.96, nå: t });
  assert.equal(klart.beste.sjanse, 'Høy');
  const skyet = nordlys({ kp: [{ tid: t, kp: 4 }], skydekke: [{ tid: t + 1.5 * 3600e3, sky: 95 }], lat: 69.65, lon: 18.96, nå: t });
  assert.equal(skyet.beste.sjanse, 'Ingen');
  const dag = nordlys({ kp: [{ tid: Date.parse('2026-06-21T10:00:00Z'), kp: 8 }], lat: 59.91, lon: 10.75, nå: Date.parse('2026-06-21T10:00:00Z') });
  assert.equal(dag.beste.sjanse, 'Ingen', 'ikke mørkt');
});

test('Frost: stasjonen og målingene time for time', () => {
  const o = tolkFrost({ id: 'SN99999', name: 'TESTSTASJON', masl: 94, distance: 3.44, geometry: { coordinates: [10.72, 59.94] } }, { data: [
    { referenceTime: '2026-12-14T11:00:00.000Z', observations: [{ elementId: 'air_temperature', value: -4.1 }, { elementId: 'wind_speed', value: 2.3 }] },
    { referenceTime: '2026-12-14T10:00:00.000Z', observations: [{ elementId: 'sum(precipitation_amount PT1H)', value: 0.4 }] }] });
  assert.deepEqual(o.stasjon, { id: 'SN99999', navn: 'TESTSTASJON', moh: 94, avstandKm: 3.4, lon: 10.72, lat: 59.94 });
  assert.deepEqual(o.punkter.map(p => [p.temp, p.nedbør, p.vind]), [[null, 0.4, null], [-4.1, null, 2.3]]);
});

test('Open-Meteo med flere modeller, og MET som tidsserie', () => {
  const d = { hourly: { time: [1797249600, 1797253200], temperature_2m_ecmwf_ifs025: [-1.2, null], precipitation_ecmwf_ifs025: [0.3, 0], wind_speed_10m_ecmwf_ifs025: [4, 5] } };
  const s = tolkOpenMeteo(d, 'ecmwf_ifs025');
  assert.equal(s.length, 1, 'timer uten temperatur hoppes over');
  assert.deepEqual(s[0], { tid: 1797249600000, temp: -1.2, nedbør: 0.3, vind: 4, kast: null, retning: null });
  const m = metSerie({ tider: [{ tid: 1, temp: 2, vind: 3, kast: 4, retning: 5, t1: { nedbør: 0.2 } }, { tid: 2, temp: 1, t1: null }] });
  assert.equal(m.length, 1);
  assert.equal(m[0].nedbør, 0.2);
});

test('steder fra Kartverket og Nominatim', () => {
  const k = fraKartverket({ skrivemåte: 'Lillehammer', navneobjekttype: 'By', kommuner: [{ kommunenavn: 'Lillehammer' }], fylker: [{ fylkesnavn: 'Innlandet' }], representasjonspunkt: { 'øst': 10.46621234, nord: 61.11531234 } });
  assert.deepEqual([k.navn, k.beskrivelse, k.id, k.lat], ['Lillehammer', 'By, Innlandet, Norge', '61.1153,10.4662', 61.1153]);
  const p = fraKartverket({ stedsnavn: [{ skrivemåte: 'Blindern' }], navneobjekttype: 'Bydel', kommuner: [{ kommunenavn: 'Oslo' }], representasjonspunkt: { 'øst': 10.72, nord: 59.94 }, meterFraPunkt: 120 });
  assert.equal(p.beskrivelse, 'Bydel i Oslo, Norge');
  assert.equal(p.avstand, 120);
  const n = fraNominatim({ lat: '48.8589', lon: '2.32', name: 'Paris', address: { city: 'Paris', state: 'Île-de-France', country: 'Frankrike', country_code: 'fr' } });
  assert.deepEqual([n.navn, n.beskrivelse, n.land], ['Paris', 'Île-de-France, Frankrike', 'FR']);
  assert.equal(rensSted({ lat: 95, lon: 0 }), null);
  assert.equal(rensSted({ lat: 1, lon: 2, tz: '../../etc' }).tz, null);
  assert.equal(stedId(59.9, 10.75), '59.9000,10.7500');
});
