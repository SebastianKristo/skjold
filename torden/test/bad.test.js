'use strict';
// Skjold Torden · badetemperatur: tolkningen av sjø (MET og Open-Meteo) og badeplassene (Havvarsel).
const test = require('node:test');
const assert = require('node:assert/strict');
const { tolkHav, tolkMarine, tolkBadeplasser } = require('../src/bad');

test('Oceanforecast: temperaturen nå og varselet videre', () => {
  const d = { geometry: { coordinates: [10.74, 59.9] }, properties: { timeseries: [
    { time: '2026-12-16T18:00:00Z', data: { instant: { details: { sea_water_temperature: 3.7 } } } },
    { time: '2026-12-16T19:00:00Z', data: { instant: { details: { sea_water_temperature: 3.6 } } } }] } };
  const s = tolkHav(d, Date.parse('2026-12-16T18:30:00Z'));
  assert.equal(s.temp, 3.7);
  assert.equal(s.neste.length, 2);
  assert.equal(tolkHav({ properties: { meta: { error: 'no data at the given location' }, timeseries: [] } }, Date.now()), null);
});

test('Open-Meteo Marine: land (bare 0 °C eller høy rute) er ikke sjø', () => {
  const sjo = { latitude: 43.7, longitude: 7.29, elevation: 15, utc_offset_seconds: 0, hourly: { time: ['2026-12-16T18:00'], sea_surface_temperature: [16.7] } };
  assert.equal(tolkMarine(sjo, Date.parse('2026-12-16T18:10:00Z')).temp, 16.7);
  assert.equal(tolkMarine({ ...sjo, hourly: { time: ['2026-12-16T18:00'], sea_surface_temperature: [0] } }, Date.now()), null);
  assert.equal(tolkMarine({ ...sjo, elevation: 667 }, Date.now()), null);
});

test('Havvarsel: badeplassene leses forsiktig', () => {
  const d = { data: { tseries: [
    { header: { extra: { name: 'Sognsvann', pos: { lat: '59.97', lon: '10.73' } } }, observations: [{ time: '2026-07-01T10:00:00Z', body: { value: '19.4' } }] },
    { header: { extra: { name: 'Uten måling', pos: { lat: '59.9', lon: '10.7' } } }, observations: [] },
    { rart: true }] } };
  const b = tolkBadeplasser(d);
  assert.equal(b.length, 1);
  assert.equal(b[0].navn, 'Sognsvann');
  assert.equal(b[0].temp, 19.4);
  assert.deepEqual(tolkBadeplasser(null), []);
});
