// Tolkingen av MET-svarene (fiktive testdata i test/fixtures, ingen nettkall).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../src/met');

const fixtur = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'locationforecast.json'), 'utf8'));

test('Locationforecast complete: tider, høyde og blokkene', () => {
  const v = M.tolkVarsel(fixtur);
  assert.equal(v.høyde, 141);
  assert.equal(v.lat, 59.9133);
  assert.equal(v.oppdatert, Date.parse('2026-12-14T10:31:12Z'));
  assert.equal(v.tider.length, 4);
  const [a, , c, d] = v.tider;
  assert.equal(a.temp, -4.2);
  assert.equal(a.kast, 6.8);
  assert.equal(a.uv, 0.1);
  assert.deepEqual({ ...a.t1 }, { symbol: 'partlycloudy_day', nedbør: 0, min: 0, maks: 0, sjanse: 4, torden: 0 });
  assert.equal(a.t6.tmaks, -2.1);
  assert.equal(a.t6.maks, 1.6);
  assert.equal(a.t12.symbol, 'snow');
  assert.equal(c.t1.torden, 12);
  assert.equal(c.t6, null);
  assert.equal(d.t1, null, 'langt fram finnes bare 6-timersblokker');
  assert.equal(d.t6.symbol, 'rainshowers_day');
  assert.equal(c.fukt, null, 'manglende verdier blir null');
});

test('tomt eller ødelagt svar gir ingen tider', () => {
  assert.deepEqual(M.tolkVarsel({}).tider, []);
  assert.deepEqual(M.tolkVarsel(null).tider, []);
  assert.equal(M.tolkVarsel({ properties: { timeseries: [{ time: 'ikke en tid', data: {} }] } }).tider.length, 0);
});

test('symbolkodene: deler, tekst og vekt', () => {
  assert.deepEqual(M.delSymbol('heavyrainshowersandthunder_night'), { grunn: 'heavyrainshowers', tid: 'night', torden: true });
  assert.deepEqual(M.delSymbol('cloudy'), { grunn: 'cloudy', tid: null, torden: false });
  assert.equal(M.symbolTekst('partlycloudy_polartwilight'), 'Delvis skyet');
  assert.equal(M.symbolTekst('snowandthunder'), 'Snø og torden');
  assert.equal(M.symbolTekst(''), '');
  assert.ok(M.vekt('heavyrain') > M.vekt('lightrain'));
  assert.ok(M.vekt('lightrainandthunder') > M.vekt('heavysnow'));
  assert.equal(M.nedbørType('lightsleetshowers_day'), 'sludd');
  assert.equal(M.nedbørType('fair_day'), null);
});

test('vind, retning og føles som', () => {
  assert.equal(M.vindNavn(0.1), 'Stille');
  assert.equal(M.vindNavn(1), 'Flau vind');
  assert.equal(M.vindNavn(9), 'Frisk bris');
  assert.equal(M.vindNavn(33), 'Orkan');
  assert.equal(M.retningNavn(92), 'øst');
  assert.equal(M.retningNavn(359), 'nord');
  assert.equal(M.retningNavn(225), 'sørvest');
  assert.equal(M.følesSom(-4, 0.5), -4, 'stille: ingen vindavkjøling');
  assert.equal(M.følesSom(15, 10), 15, 'over 10 °C: ingen vindavkjøling');
  assert.equal(M.følesSom(-10, 8), -19);
});

test('Nowcast: tekst for nedbør de neste 90 minuttene', () => {
  const nå = Date.parse('2026-12-14T12:00:00Z');
  const lag = rater => ({ properties: { meta: { radar_coverage: 'ok' }, timeseries: rater.map((r, i) => ({ time: new Date(nå + i * 300e3).toISOString(), data: { instant: { details: { precipitation_rate: r } } } })) } });
  assert.equal(M.tolkNowcast(lag(Array(19).fill(0)), nå).tekst, 'Ingen nedbør de neste 90 minuttene.');
  assert.equal(M.tolkNowcast(lag([0, 0, 0, 0, 0, 0.4, 0.8, 0]), nå).tekst, 'Nedbør om 25 minutter.');
  assert.equal(M.tolkNowcast(lag([1.2, 1, 0.5, 0, 0]), nå).tekst, 'Nedbør nå. Opphold om 15 minutter.');
  assert.equal(M.tolkNowcast(lag([1, 1, 1]), nå).tekst, 'Nedbør nå og de neste 90 minuttene.');
  const ingen = M.tolkNowcast({ properties: { meta: { radar_coverage: 'no coverage' }, timeseries: [] } }, nå);
  assert.equal(ingen.dekning, false);
});

test('Sunrise 3.0: vanlig dag, mørketid og midnattssol', () => {
  const s = M.tolkSol({ properties: { sunrise: { time: '2026-12-14T09:17+01:00' }, sunset: { time: '2026-12-14T15:12+01:00' }, solarnoon: { time: '2026-12-14T12:14+01:00', disc_centre_elevation: 6.6 } } });
  assert.equal(s.tilstand, 'vanlig');
  assert.equal(s.lengdeMin, 355);
  assert.equal(M.tolkSol({ properties: { sunrise: { time: null }, sunset: { time: null }, solarnoon: { disc_centre_elevation: -2.4 } } }).tilstand, 'mørketid');
  assert.equal(M.tolkSol({ properties: { sunrise: { time: null }, sunset: { time: null }, solarnoon: { disc_centre_elevation: 40 } } }).tilstand, 'midnattssol');
});

test('MetAlerts: nivå fra awareness_level, rødt først', () => {
  const l = M.tolkFarevarsler({ features: [
    { properties: { title: 'Vind', awareness_level: '2; yellow; Moderate' }, when: { interval: ['2026-12-14T12:00:00+00:00', '2026-12-15T06:00:00+00:00'] } },
    { properties: { title: 'Ekstremvær', awareness_level: '4; red; Extreme' } },
  ] });
  assert.deepEqual(l.map(x => [x.tittel, x.nivå]), [['Ekstremvær', 'rødt'], ['Vind', 'gult']]);
  assert.equal(l[1].til, Date.parse('2026-12-15T06:00:00Z'));
  assert.deepEqual(M.tolkFarevarsler({}), []);
});

test('MetAlerts: kort tittel uten nivå, område og tider', () => {
  assert.equal(M.kortTittel('Is, gult nivå, Deler av Østlandet, 2026-12-16T00:00:00+00:00, 2026-12-16T07:00:00+00:00', 'Deler av Østlandet'), 'Is');
  assert.equal(M.kortTittel('Kuling, E3, 16 desember 06:00 UTC til 16 desember 06:00 UTC.', 'E3'), 'Kuling');
  assert.equal(M.kortTittel('Vind', ''), 'Vind');
});

test('luftkvalitet: indeksen og nivået nå', () => {
  const nå = Date.parse('2026-12-14T12:30:00Z');
  const l = M.tolkLuft({ meta: { location: { name: 'Grünerløkka' } }, data: { time: [
    { from: '2026-12-14T12:00:00Z', to: '2026-12-14T13:00:00Z', variables: { AQI: { value: 2.4 }, pm25_concentration: { value: 9 } } },
    { from: '2026-12-14T13:00:00Z', to: '2026-12-14T14:00:00Z', variables: { AQI: { value: 1.2 } } }] } }, nå);
  assert.equal(l.stasjon, 'Grünerløkka');
  assert.equal(l.nå.nivå, 'Moderat');
  assert.equal(l.nå.pm25, 9);
  assert.equal(l.neste.length, 2);
  assert.equal(M.luftNivå(4.2), 'Svært høy');
  assert.equal(M.uvNivå(6.5), 'Høy');
  assert.equal(M.uvNivå(0.2), 'Ingen');
});

test('Subseasonal: ett døgn per verdi, hopper over ufullstendige', () => {
  const svar = { properties: { timeseries: [
    { time: '2026-12-26T00:00:00Z', data: { next_24_hours: { details: { air_temperature_min: -3.4, air_temperature_max: 1.2,
      precipitation_amount: 2.5, probability_of_precipitation: 64.2, probability_of_frost: 90 } } } },
    { time: '2026-12-27T00:00:00Z', data: { next_24_hours: { details: { air_temperature_min: -1 } } } },
    { time: '2026-12-28T00:00:00Z', data: {} },
  ] } };
  const l = M.tolkLangtid(svar);
  assert.equal(l.length, 1);
  assert.deepEqual(l[0], { dato: '2026-12-26', tmin: -3.4, tmaks: 1.2, nedbør: 2.5, sjanse: 64.2, frost: 90 });
  assert.deepEqual(M.tolkLangtid(null), []);
});
