// Sammenligningen av kildene. Fiktive tidsserier, ingen nettkall.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sammenlign, enighet, enighetTekst, samle } = require('../src/sammenligning');
const { fraLokal } = require('../src/tid');

const H = 3600e3;
const serie = (start, f) => Array.from({ length: 72 }, (_, i) => ({ tid: start + i * H, ...f(i) }));

test('enighet: like kilder gir 100, store avvik gir lite', () => {
  assert.equal(enighet({ temp: [2, 2, 2], nedbør: [0, 0, 0], vind: [4, 4, 4] }), 100);
  assert.ok(enighet({ temp: [0, 7], nedbør: [0, 6], vind: [2, 12] }) < 20);
  assert.ok(enighet({ temp: [1, 2], nedbør: [0, 0], vind: [3, 4] }) > 85);
  // Uenige om det blir nedbør i det hele tatt trekker mer enn ulik mengde når begge er våte.
  assert.ok(enighet({ temp: [0, 0], nedbør: [0, 2], vind: [3, 3] }) < enighet({ temp: [0, 0], nedbør: [2, 4], vind: [3, 3] }));
  assert.equal(enighet({ temp: [5, null], nedbør: [null, 1], vind: [] }), 100, 'én kilde: ingenting å være uenig om');
  assert.equal(enighetTekst(85), 'Svært enige');
  assert.equal(enighetTekst(30), 'Uenige');
});

test('samle: høyeste temperatur, sum nedbør og sterkeste vind i perioden', () => {
  const s = serie(0, i => ({ temp: i, nedbør: 0.5, vind: i % 5, kast: 9 }));
  assert.deepEqual(samle(s, 0, 6 * H), { temp: 5, nedbør: 3, vind: 4, kast: 9, timer: 6 });
  assert.equal(samle(s, 100 * H, 106 * H), null);
});

test('sammenlign: avvik mot MET per periode, snittavvik og samlet enighet', () => {
  const tz = 'Europe/Oslo';
  const nå = fraLokal('2026-12-14', 0, tz);
  const met = serie(nå, i => ({ temp: -2, nedbør: i % 6 === 0 ? 0.6 : 0, vind: 4, kast: 7 }));
  const varm = serie(nå, i => ({ temp: 0, nedbør: i % 6 === 0 ? 0.6 : 0, vind: 6, kast: 10 }));
  const lik = serie(nå, () => ({ temp: -2, nedbør: 0, vind: 4, kast: 7 }));
  const r = sammenlign([{ id: 'met', navn: 'MET', serie: met }, { id: 'a', navn: 'Varm', serie: varm }, { id: 'b', navn: 'Tørr', serie: lik }], { tz, nå });
  assert.equal(r.referanse, 'met');
  assert.equal(r.timer.length, 48);
  assert.equal(r.perioder.length, 12, 'fire perioder i tre døgn');
  const første = r.perioder[0];
  assert.equal(første.navn, '00–06');
  assert.equal(første.verdier[0].avvik, null);
  assert.deepEqual(første.verdier[1].avvik, { temp: 2, nedbør: 0, vind: 2 });
  assert.deepEqual(første.verdier[2].avvik, { temp: 0, nedbør: -0.6, vind: 0 });
  const [, a, b] = r.kilder;
  assert.equal(a.temp, 2);
  assert.equal(a.tempSkjevhet, 2, 'varmere enn MET');
  assert.equal(a.vind, 2);
  assert.equal(b.temp, 0);
  assert.equal(b.nedbørSum, 0);
  assert.equal(b.nedbørSumRef, 4.8);
  assert.ok(r.enighet > 40 && r.enighet < 90, 'litt uenige: ' + r.enighet);
  assert.ok(r.enighetTekst);
});

test('kilder uten verdi for en time teller ikke', () => {
  const nå = Date.parse('2026-12-14T00:00:00Z');
  const met = serie(nå, () => ({ temp: 1, nedbør: 0, vind: 3 }));
  const kort = serie(nå, () => ({ temp: 1, nedbør: 0, vind: 3 })).slice(0, 10);
  const r = sammenlign([{ id: 'met', navn: 'MET', serie: met }, { id: 'k', navn: 'Kort', serie: kort }], { tz: 'UTC', nå });
  assert.equal(r.kilder[1].timer, 10);
  assert.equal(r.timer[20].verdier[1], null);
  assert.equal(r.timer[20].enighet, 100);
});
