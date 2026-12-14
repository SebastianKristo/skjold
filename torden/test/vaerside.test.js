// Værsiden (som i Skjoldlab-appen) og «MET mot ECMWF»: rene funksjoner og rutene med den falske datakilden.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./hjelp');
const { wmoSymbol, solOppNed, måne, fyllHull, ukasVær } = require('../src/vaerside');

const OSLO = 'lat=59.9133&lon=10.7389&tz=Europe/Oslo';

test('WMO-koder blir MET-koder med dag og natt', () => {
  assert.equal(wmoSymbol(0, true), 'clearsky_day');
  assert.equal(wmoSymbol(2, false), 'partlycloudy_night');
  assert.equal(wmoSymbol(3, true), 'cloudy');
  assert.equal(wmoSymbol(63, true), 'rain');
  assert.equal(wmoSymbol(81, true), 'rainshowers_day');
  assert.equal(wmoSymbol(75, true), 'heavysnow');
  assert.equal(wmoSymbol(95, false), 'rainandthunder');
  assert.equal(wmoSymbol(null), null);
});

test('sola: vanlig dag i Oslo, mørketid i Tromsø og midnattssol om sommeren', () => {
  const oslo = solOppNed('2026-12-14', 59.91, 10.75, 'Europe/Oslo');
  assert.equal(oslo.tilstand, 'vanlig');
  const opp = new Date(oslo.opp), ned = new Date(oslo.ned);
  assert.ok(opp.getUTCHours() >= 7 && opp.getUTCHours() <= 9, 'soloppgang rundt 09.15 norsk tid');
  assert.ok(ned.getUTCHours() >= 13 && ned.getUTCHours() <= 15, 'solnedgang rundt 15.15 norsk tid');
  assert.ok(oslo.lengdeMin > 330 && oslo.lengdeMin < 380);
  assert.equal(solOppNed('2026-12-20', 69.65, 18.96, 'Europe/Oslo').tilstand, 'mørketid');
  assert.equal(solOppNed('2026-06-21', 69.65, 18.96, 'Europe/Oslo').tilstand, 'midnattssol');
});

test('månen: fase, belyst andel og neste fullmåne', () => {
  const full = måne(Date.UTC(2026, 0, 3, 10), 'Europe/Oslo');   // fullmåne 3. januar 2026
  assert.equal(full.navn, 'Fullmåne');
  assert.ok(full.belyst >= 98);
  const ny = måne(Date.UTC(2026, 0, 18, 20), 'Europe/Oslo');    // nymåne 18. januar 2026
  assert.equal(ny.navn, 'Nymåne');
  assert.ok(ny.nesteFull > '2026-01-18' && ny.nesteFull < '2026-02-05');
});

test('hull fylles bare mellom kjente verdier', () => {
  const l = [{ t: null }, { t: 0 }, { t: null }, { t: null }, { t: 3 }, { t: null }];
  fyllHull(l, 't');
  assert.deepEqual(l.map(x => x.t), [null, 0, 1, 2, 3, null]);
});

test('Glimt · ukas vær: tre figurer, tall og råd', () => {
  const d = (dato, maks, mm, sol = 2) => ({ dato, maks, min: maks - 5, mm, vind: 4, sol });
  const denne = [d('2026-12-14', 4, 0), d('2026-12-15', 6, 3), d('2026-12-16', 9, 0, 6), d('2026-12-17', 5, 0), d('2026-12-18', 3, 1.2), d('2026-12-19', 4, 0), d('2026-12-20', 5, 0)];
  const forrige = denne.map((x, i) => d(`2026-12-0${7 + Math.min(i, 2)}`, x.maks - 2, 0.5));
  const u = ukasVær(denne, forrige, { iDag: '2026-12-14' });
  assert.deepEqual(u.figurer.map(f => f.navn), ['Sky', 'Ugle', 'Spire']);
  assert.match(u.spire.tekst, /^Beste dag ute er onsdag med 9° og sol\./);
  assert.match(u.spire.tekst, /paraply i morgen og fredag/);
  assert.equal(u.sky.tall[0][0], 'TEMP');
  assert.equal(u.sky.tall[0][2], 'mot forrige uke');
  assert.deepEqual(u.ugle.rader.map(r => r[0]), ['Beste dag ute', 'Paraply', 'Klær']);
  // Uten forrige uke: snittet i stedet for endringen.
  assert.equal(ukasVær(denne, [], { iDag: '2026-12-14' }).sky.tall[0][2], 'snitt denne uka');
});

test('rutene: /api/vaerside og /api/sammenligning/uke', async () => {
  const s = await startServer();
  try {
    const k = s.klient();
    assert.equal((await k('GET', '/api/vaerside?' + OSLO)).status, 401);
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const v = (await k('GET', '/api/vaerside?' + OSLO)).data;
    assert.equal(typeof v.nå.temp, 'number');
    assert.ok(['stiger', 'synker', 'stabilt'].includes(v.nå.trykkTrend));
    assert.equal(typeof v.nå.sikt, 'number');
    assert.equal(v.timer.length, 24);
    assert.equal(v.dager.length, 7);
    for (const d of v.dager) {
      assert.ok(d.timer.length >= 23 && d.timer.length <= 25);
      assert.ok(d.tmaks >= d.tmin);
      assert.ok(!/_night$/.test(d.symbol || ''));
      assert.ok(d.måne.navn);
    }
    assert.ok(v.dager.every(d => d.timer.every(t => t.temp !== null)), 'ingen hull i temperaturen');
    assert.equal(v.iGår.timer.length, 24);
    assert.ok(v.måne.nesteFull && v.måne.nesteNy);
    assert.ok(v.uke.sky.tekst && v.uke.ugle.tekst && v.uke.spire.tekst);
    assert.deepEqual(v.kreditering, ['met', 'openmeteo']);

    const c = (await k('GET', '/api/sammenligning/uke?' + OSLO)).data;
    assert.deepEqual(c.kilder.map(x => x.navn), ['MET', 'ECMWF']);
    assert.ok(c.dager.length >= 6);
    assert.ok(['god', 'middels', 'dårlig'].includes(c.enighet));
    assert.equal(c.antallEnige, c.dager.filter(d => d.enige).length);
    assert.ok(c.glimt.length > 20);
    assert.ok(c.timer.length >= 20);
    assert.ok(!JSON.stringify(c).match(/yr\.no|storm/i), 'ingen Yr- eller Storm-navn');
  } finally { await s.stopp() }
});
