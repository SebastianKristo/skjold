// Periodene (00–06, 06–12, 12–18, 18–00), time for time, dag for dag og teksten. Fiktive tider, ingen nettkall.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../src/varsel');
const { fraLokal, lokal, plussDager, ukenummer, offsetTekst } = require('../src/tid');

const TZ = 'Europe/Oslo';
const H = 3600e3;
/** Timeverdier fra en lokal dato og time, med en funksjon for nedbør og temperatur. */
function lagTider(fraDato, timer, f) {
  const start = fraLokal(fraDato, 0, TZ), tider = [];
  for (let i = 0; i < timer; i++) {
    const t = start + i * H, { temp, ned, vind = 3, kast = 6, symbol = 'cloudy' } = f(i, t);
    tider.push({ tid: t, temp, vind, kast, retning: 180, fukt: 80, trykk: 1010, sky: 90, uv: 0,
      t1: { symbol, nedbør: ned, min: ned / 2, maks: ned * 2, sjanse: ned ? 60 : 5, torden: 0 },
      t6: { symbol: ned ? 'rain' : 'cloudy', nedbør: 0, min: 0, maks: 0, sjanse: 10, tmin: temp - 1, tmaks: temp + 1 }, t12: null });
  }
  return tider;
}

test('lokal tid: midnatt i Oslo vinter og sommer', () => {
  assert.equal(new Date(fraLokal('2026-12-14', 0, TZ)).toISOString(), '2026-12-13T23:00:00.000Z');
  assert.equal(new Date(fraLokal('2026-07-01', 0, TZ)).toISOString(), '2026-06-30T22:00:00.000Z');
  assert.equal(new Date(fraLokal('2026-03-29', 6, TZ)).toISOString(), '2026-03-29T04:00:00.000Z', 'etter overgangen til sommertid');
  assert.equal(lokal(Date.parse('2026-12-13T23:30:00Z'), TZ).dato, '2026-12-14');
  assert.equal(plussDager('2026-12-31', 1), '2027-01-01');
  assert.equal(ukenummer('2026-12-14'), 51);
  assert.equal(offsetTekst(Date.parse('2026-12-14T12:00:00Z'), TZ), '+01:00');
  assert.equal(offsetTekst(Date.parse('2026-12-14T12:00:00Z'), 'America/Los_Angeles'), '-08:00');
});

test('fire perioder per døgn, med sum, intervall, høyeste temperatur og sterkeste vind', () => {
  // Regn 0,5 mm i timen fra kl. 13 til 16 lokal tid, og sterkest vind kl. 20.
  const tider = lagTider('2026-12-14', 48, (i) => ({ temp: -5 + (i % 24) / 4, ned: i >= 13 && i <= 16 ? 0.5 : 0, vind: i === 20 ? 11 : 3, kast: i === 20 ? 19 : 6 }));
  const nå = fraLokal('2026-12-14', 0, TZ);
  const p = V.perioder({ tider }, { tz: TZ, nå, dager: 2 });
  assert.equal(p.length, 2);
  assert.equal(p[0].dato, '2026-12-14');
  assert.deepEqual(p[0].perioder.map(x => x.navn), ['00–06', '06–12', '12–18', '18–00']);
  const ettermiddag = p[0].perioder[2];
  assert.equal(ettermiddag.nedbør, 2);
  assert.equal(ettermiddag.nedbørMin, 1);
  assert.equal(ettermiddag.nedbørMaks, 4);
  assert.equal(ettermiddag.temp, Math.round(-5 + 17 / 4), 'høyeste temperatur i perioden');
  assert.equal(ettermiddag.sjanse, 60);
  const kveld = p[0].perioder[3];
  assert.equal(kveld.vind, 11);
  assert.equal(kveld.kast, 19);
  assert.equal(kveld.nedbør, 0);
  assert.equal(new Date(kveld.til).toISOString(), '2026-12-14T23:00:00.000Z');
});

test('perioder som er over, tas ikke med; den som pågår, er med', () => {
  const tider = lagTider('2026-12-14', 48, () => ({ temp: 0, ned: 0 }));
  const nå = fraLokal('2026-12-14', 14, TZ);
  const p = V.perioder({ tider }, { tz: TZ, nå, dager: 2 });
  assert.deepEqual(p[0].perioder.map(x => x.navn), ['12–18', '18–00']);
  assert.equal(p[1].perioder.length, 4);
});

test('uten timeverdier brukes 6-timersblokken som starter nærmest (MET har 01, 07, 13, 19 om vinteren)', () => {
  const start = fraLokal('2026-12-20', 1, TZ);
  const tider = [0, 6, 12, 18].map((h, i) => ({ tid: start + h * H, temp: i, vind: 4 + i, kast: 8 + i, retning: 90, t1: null, t12: null,
    t6: { symbol: ['clearsky_night', 'fair_day', 'rainshowers_day', 'cloudy'][i], nedbør: i === 2 ? 3.1 : 0, min: i === 2 ? 1.2 : 0, maks: i === 2 ? 6.4 : 0, sjanse: 70, tmin: i - 1, tmaks: i + 2 } }));
  const p = V.perioder({ tider }, { tz: TZ, nå: start - 30 * 60e3, dager: 1 });
  const [natt, , dag] = p[0].perioder;
  assert.equal(natt.symbol, 'clearsky_night');
  assert.equal(dag.symbol, 'rainshowers_day');
  assert.equal(dag.nedbørMin, 1.2);
  assert.equal(dag.nedbørMaks, 6.4);
  assert.equal(dag.temp, 4, 'tmaks fra blokken');
});

test('dag for dag: laveste og høyeste temperatur, nedbør og sannsynlighet', () => {
  const tider = lagTider('2026-12-14', 72, (i) => ({ temp: (i % 24) - 10, ned: i === 30 ? 1.4 : 0 }));
  const d = V.dager({ tider }, { tz: TZ, nå: fraLokal('2026-12-14', 0, TZ) });
  assert.equal(d.length, 3);
  assert.deepEqual([d[0].tmin, d[0].tmaks], [-10, 13]);
  assert.equal(d[1].nedbør, 1.4);
  assert.equal(d[1].sjanse, 60);
  assert.equal(d[0].sjanse, 5);
});

test('time for time og «nå»', () => {
  const tider = lagTider('2026-12-14', 30, (i) => ({ temp: -3.6 + i * 0.1, ned: 0, vind: 8.5 }));
  const t = V.timer({ tider }, '2026-12-14', { tz: TZ, nå: fraLokal('2026-12-14', 10, TZ) });
  assert.equal(t.length, 15, 'fra timen før nå og ut døgnet');
  assert.equal(t[0].timer, 1);
  const n = V.nå({ tider }, { nå: fraLokal('2026-12-14', 10, TZ) + 20 * 60e3 });
  assert.equal(n.vindNavn, 'Frisk bris');
  assert.equal(n.fra, 'sør');
  assert.ok(n.følesSom < n.temp);
});

test('teksten om været slår sammen like deler', () => {
  const tider = lagTider('2026-12-14', 48, (i) => ({ temp: -2, ned: i >= 30 && i < 36 ? 1 : 0, symbol: i >= 30 && i < 36 ? 'snow' : 'cloudy' }));
  for (const t of tider) t.t6 = null;
  const tekst = V.beskrivelse({ tider }, { tz: TZ, nå: fraLokal('2026-12-14', 19, TZ) });
  assert.equal(tekst, 'Skyet i kveld og natt til i morgen. Snø i morgen formiddag.');
});

test('21 dager: MET først, så medianen fra ensemblet med sannsynlighet for nedbør', () => {
  const start = Date.parse('2026-12-24T00:00:00Z');
  const time = [], hourly = { time };
  for (let i = 0; i < 72; i++) time.push((start + i * H) / 1000);
  hourly.temperature_2m = time.map((_, i) => (i % 24) / 2);
  hourly.temperature_2m_member01 = time.map((_, i) => (i % 24) / 2 + 2);
  hourly.temperature_2m_member02 = time.map((_, i) => (i % 24) / 2 - 2);
  hourly.precipitation = time.map(() => 0);
  hourly.precipitation_member01 = time.map(() => 0.1);
  hourly.precipitation_member02 = time.map(() => 0);
  const e = V.ensembleDager({ hourly }, { tz: 'UTC' });
  assert.equal(e.length, 3);
  assert.deepEqual([e[0].tmin, e[0].tmaks], [0, 12]);
  assert.equal(e[0].sjanse, 33, 'ett av tre medlemmer har minst 0,5 mm');
  const met = [{ dato: '2026-12-23' }, { dato: '2026-12-24' }];
  const l = V.langtid(met, e, 4);
  assert.deepEqual(l.map(d => d.dato), ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
});

test('21 dager: MET Locationforecast, så MET Subseasonal, så ensemblet bare der MET mangler', () => {
  const met = [{ dato: '2026-12-23', kilde: undefined }, { dato: '2026-12-24' }];
  const lang = V.metLangtidDager([{ dato: '2026-12-24', tmin: -1.4, tmaks: 2.6, nedbør: 1.04, sjanse: 55.5 },
    { dato: '2026-12-25', tmin: -1.4, tmaks: 2.6, nedbør: 1.04, sjanse: 55.5 }]);
  assert.deepEqual(lang[1], { dato: '2026-12-25', symbol: null, tmin: -1, tmaks: 3, nedbør: 1, sjanse: 56, kilde: 'met-langtid' });
  const ens = [{ dato: '2026-12-25', kilde: 'ensemble' }, { dato: '2026-12-26', kilde: 'ensemble' }];
  const l = V.langtid(V.langtid(met, lang, 4), ens, 4);
  assert.deepEqual(l.map(d => [d.dato, d.kilde]), [['2026-12-23', undefined], ['2026-12-24', undefined],
    ['2026-12-25', 'met-langtid'], ['2026-12-26', 'ensemble']]);
});
