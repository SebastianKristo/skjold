// Himmelen i web-appen bruker samme lag og frø som Apple og Android.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const himmel = import('../public/himmel.js');

test('regnstripen følger dråpen uten mellomrom ved 20 og 30 bilder i sekundet', async () => {
  const { regnStrek, himmelValgFraKode } = await himmel;
  for (const [b, h] of [[390, 844], [1024, 1366], [1280, 720], [320, 100]]) {
    for (const kode of ['lightrain', 'rain', 'heavyrainshowers', 'rainandthunder', 'sleet']) {
      for (const retning of [90, 270]) {
        const valg = himmelValgFraKode(kode, { vind: 25, retning });
        for (const z of [0, 0.5, 1]) {
          const p = { x: 0.5, y: 0.3, z, f: 1.2 };
          const start = regnStrek(p, b, h, 0, valg);
          assert.ok(start.dy > 0 && start.dy <= 20);
          assert.ok(Math.abs(start.dx / start.dy) < 0.12);
          assert.equal(Math.sign(start.dx), Math.sign(valg.vindX));
          for (const fps of [20, 30]) {
            const neste = regnStrek(p, b, h, 1 / fps, valg);
            const fall = neste.y - start.y;
            assert.ok(fall > 0 && fall <= start.dy + 1e-8);
            assert.ok(Math.abs(neste.x - start.x - fall * start.dx / start.dy) < 1e-8);
          }
        }
      }
    }
  }
});

test('vindstille regn faller rett ned og får ny bane utenfor skjermen', async () => {
  const { regnStrek, himmelValgFraKode } = await himmel;
  const valg = himmelValgFraKode('rain', { vind: 0, retning: 270 });
  const p = { x: 0.3, y: 0, z: 0.8, f: 1 };
  const strek = t => regnStrek(p, 390, 844, t, valg);
  const { dy, x } = strek(0);
  const omløp = (844 + 2 * dy) / (20 * dy);
  const før = strek(omløp - 0.001), etter = strek(omløp + 0.001);
  assert.equal(før.x, x);
  assert.ok(før.y > 844 && etter.y < 0);
  assert.notEqual(etter.x, før.x);
});

test('skylagene får færre åpninger fra lettskyet til overskyet', async () => {
  const { himmelValgFraKode, skyLagFor } = await himmel;
  const dekker = ['fair_day', 'partlycloudy_day', 'rainshowers_day', 'cloudy'].map(kode =>
    skyLagFor(himmelValgFraKode(kode)).filter(l => l.form === 'lag'));
  for (const lag of dekker) {
    assert.deepEqual(lag.map(l => l.frø), [23, 31]);
    assert.ok(lag[0].fart > 0 && lag[0].fart < lag[1].fart);
  }
  for (let i = 1; i < dekker.length; i++) {
    for (const j of [0, 1]) {
      assert.ok(dekker[i][j].dekning > dekker[i - 1][j].dekning);
      assert.ok(dekker[i][j].alfa > dekker[i - 1][j].alfa);
    }
  }
  assert.ok(skyLagFor(himmelValgFraKode('clearsky_day')).every(l => l.form === 'slør'));
});

test('regn og overskyet har samme skydekke, med et ekstra lavt slør ved regn', async () => {
  const { himmelValgFraKode, skyLagFor } = await himmel;
  const regn = skyLagFor(himmelValgFraKode('rain'));
  assert.deepEqual(regn.slice(0, -1), skyLagFor(himmelValgFraKode('cloudy')));
  assert.equal(regn.at(-1).form, 'slør');
  assert.ok(regn.at(-1).mørkere > 0);
});

test('byger beholder nedbøren og begge vindretningene gir samme skymønster', async () => {
  const { himmelValgFraKode, skyLagFor } = await himmel;
  for (const [grunn, nedfall] of [['rain', 'regn'], ['snow', 'snø'], ['sleet', 'sludd']]) {
    const vest = himmelValgFraKode(grunn + 'showers_day', { retning: 270 });
    const øst = himmelValgFraKode(grunn + 'showers_night', { retning: 90 });
    assert.equal(vest.nedfall, nedfall);
    assert.ok(vest.byger && vest.dekke < himmelValgFraKode(grunn).dekke);
    assert.ok(vest.vindX > 0 && øst.vindX < 0);
    assert.deepEqual(skyLagFor(vest), skyLagFor(øst));
  }
});

test('alle værsymboler har gyldige, sammenhengende lag ved alle tider på døgnet', async () => {
  const { VÆRTYPER, himmelValgFraKode, skyLagFor } = await himmel;
  for (const [grunn] of VÆRTYPER) {
    for (const tid of ['day', 'night', 'polartwilight']) {
      const lag = skyLagFor(himmelValgFraKode(grunn + '_' + tid));
      assert.ok(lag.length > 0 && lag.length <= 4);
      for (const l of lag) {
        assert.ok(l.form === 'lag' || l.form === 'slør');
        assert.ok(l.alfa > 0 && l.alfa <= 1 && l.dekning > 0 && l.dekning <= 1);
        assert.ok(l.bredde > 0 && l.hf > 0 && l.fart > 0);
      }
    }
  }
});
