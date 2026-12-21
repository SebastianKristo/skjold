// Tester for sveipet i visningen og årsfeltet (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nyMedieSide, visningsSkala, flytSkala, bildeinfoDrag, lukkBildeinfo, fitSize, starterNed, bildeRekt, ipadRamme, restTid, bildeKurve, APNE_MS, returMs, draRekt, mellom, skalApneInfo, skalLukke, sveipBakgrunn, sveipFremdrift, sveipRetning, sveipSkala, utglidningMs } from '../src/sveip.ts';
import { aarsEtiketter, lagTikker } from '../src/aarsfelt.ts';

test('sveip: retning bare når det er tydelig loddrett', () => {
  assert.equal(sveipRetning(0, 5), null, 'for kort');
  assert.equal(sveipRetning(0, 8), 'ned', 'bestemmes alt etter 8 punkter');
  assert.equal(sveipRetning(7, 9), 'ned', 'litt skrått nedover er også et sveip');
  assert.equal(sveipRetning(10, 10), null, 'like mye til siden: bladingen får det');
  assert.equal(sveipRetning(2, 20), 'ned');
  assert.equal(sveipRetning(-3, -20), 'opp');
  assert.equal(sveipRetning(20, 20), null, 'på skrå: bladingen får det');
  assert.equal(sveipRetning(40, 10), null, 'vannrett');
});

test('sveip: lukk etter terskel eller fart, ellers sprett tilbake', () => {
  const h = 800;
  assert.equal(skalLukke(50, 0, h), false, 'kort drag uten fart');
  assert.equal(skalLukke(130, 0, h), true, 'forbi terskelen (15 % av høyden)');
  assert.equal(skalLukke(110, 0, h), false, 'under 120 på en høy skjerm');
  assert.equal(skalLukke(105, 0, 500), true, 'minst 100 på en lav skjerm');
  assert.equal(skalLukke(30, 1.2, h), true, 'kastet ned med fart');
  assert.equal(skalLukke(10, 1.2, h), false, 'fart, men nesten ikke flyttet');
  assert.equal(skalLukke(300, -0.8, h), false, 'dratt tilbake opp før slipp');
  assert.equal(skalLukke(-50, 0, h), false);
});

test('sveip: fremdrift og skala', () => {
  assert.equal(sveipFremdrift(0, 800), 0);
  assert.equal(sveipFremdrift(200, 800), 0.5);
  assert.equal(sveipFremdrift(2000, 800), 1);
  assert.equal(sveipFremdrift(-100, 800), 0);
  assert.equal(sveipSkala(0, 800), 1);
  assert.equal(sveipSkala(400, 800), 0.7);
  assert.equal(sveipSkala(9999, 800), 0.7);
  assert.equal(sveipSkala(-200, 800), 1, 'opp krymper ikke');
  assert.equal(sveipBakgrunn(0, 800), 1);
  assert.equal(sveipBakgrunn(-50, 800), 1);
  assert.equal(sveipBakgrunn(180, 800), 0.5);
  assert.equal(sveipBakgrunn(900, 800), 0);
});

test('sveip: hero regner ut hvor bildet står og flyr', () => {
  const fra = { x: 0, y: 100, w: 400, h: 300 };
  assert.deepEqual(draRekt(fra, 0, 0, 1), fra);
  // Krympet til halvparten rundt midten (200, 250), og flyttet 10 til høyre og 50 ned.
  assert.deepEqual(draRekt(fra, 10, 50, 0.5), { x: 110, y: 225, w: 200, h: 150 });
  const til = { x: 20, y: 40, w: 100, h: 100 };
  assert.deepEqual(mellom(fra, til, 0), fra);
  assert.deepEqual(mellom(fra, til, 1), til);
  assert.deepEqual(mellom(fra, til, 0.5), { x: 10, y: 70, w: 250, h: 200 });
});

test('sveip: utglidningen er kort, og raskere med fart', () => {
  assert.equal(utglidningMs(150, 0, 800), 220, 'sakte slipp: aldri tregere enn 220 ms');
  assert.equal(utglidningMs(150, 5, 800), 140, 'kastet hardt: aldri under 140 ms');
  assert.equal(utglidningMs(200, 3, 800), 200);
  assert.ok(utglidningMs(100, 2, 800) <= 220);
});

test('sveip: opp åpner info', () => {
  assert.equal(skalApneInfo(-80, 0), true);
  assert.equal(skalApneInfo(-30, -1), true);
  assert.equal(skalApneInfo(-30, 0), false);
  assert.equal(skalApneInfo(40, -1), false);
});

const yrs = (l: [string, number][]) => l.map(([year, pos]) => ({ year, pos }));
const names = (l: { year: string }[]) => l.map((x) => x.year);

test('årsfelt: ingen kollisjoner, første og siste år alltid med', () => {
  // Fra skjermbildet: mange år tett i bunnen av feltet.
  const alle = yrs([['2026', 22], ['2025', 120], ['2024', 260], ['2020', 380], ['2016', 500], ['2013', 512], ['2010', 524], ['2008', 536]]);
  const ut = aarsEtiketter(alle, 30);
  assert.deepEqual(names(ut), ['2026', '2025', '2024', '2020', '2016', '2008']);
  for (let i = 1; i < ut.length; i++) assert.ok(ut[i].pos - ut[i - 1].pos >= 30, 'minst 30 mellom');
});

test('årsfelt: siste år vinner over et år like før', () => {
  const ut = aarsEtiketter(yrs([['2024', 0], ['2023', 100], ['2022', 110]]), 30);
  assert.deepEqual(names(ut), ['2024', '2022']);
});

test('årsfelt: hvert år én gang, også når året kommer igjen senere', () => {
  const ut = aarsEtiketter(yrs([['2020', 0], ['2019', 50], ['2020', 100], ['2018', 150]]), 30);
  assert.deepEqual(names(ut), ['2020', '2019', '2018']);
});

test('årsfelt: første og siste kolliderer, bare det første vises', () => {
  assert.deepEqual(names(aarsEtiketter(yrs([['2021', 10], ['2020', 20]]), 30)), ['2021']);
  assert.deepEqual(names(aarsEtiketter(yrs([['2021', 10]]), 30)), ['2021']);
  assert.deepEqual(aarsEtiketter([], 30), []);
});

test('årsfelt: år under boblen skjules', () => {
  const ut = aarsEtiketter(yrs([['2024', 0], ['2023', 100], ['2022', 200]]), 30, { fra: 80, til: 120 });
  assert.deepEqual(names(ut), ['2024', '2022']);
});

test('tikk: når året endres, høyst hvert 40. ms', () => {
  const t = lagTikker(40);
  assert.equal(t.tikk(0), true, 'grep håndtaket');
  assert.equal(t.endret('2020', 5), false, 'første år er ikke en endring');
  assert.equal(t.endret('2020', 100), false, 'samme år');
  assert.equal(t.endret('2019', 110), true);
  assert.equal(t.endret('2018', 130), false, 'for tett etter forrige tikk');
  assert.equal(t.endret('2017', 151), true);
  t.nullstill(null);
  assert.equal(t.endret('2016', 500), false, 'nytt drag: første år er ikke en endring');
});

test('kort kast ned lukker raskt, et lite rykk blir i visningen', () => {
  assert.equal(skalLukke(20, 0.7, 870), true);
  assert.equal(skalLukke(15, 2, 870), false);
  assert.equal(returMs(1), 180);
  assert.equal(returMs(6), 155);
  assert.ok(returMs(0) < APNE_MS);
});

test('iPad: åpningen lander mellom knappene og filmstripen i begge retninger', () => {
  const { marginTop, marginBottom } = ipadRamme(32, 20, false, true);
  const a = { width: 2420, height: 1668 };
  const liggende = bildeRekt(a, { x: 0, y: marginTop, w: 1210, h: 834 - marginTop - marginBottom });
  assert.equal(liggende.y, 94);
  assert.equal(liggende.h, 659);
  assert.equal(liggende.x + liggende.w / 2, 605);
  const staende = bildeRekt(a, { x: 0, y: marginTop, w: 834, h: 1210 - marginTop - marginBottom });
  assert.ok(Math.abs(staende.w - 834) < 0.001);
  assert.equal(staende.y + staende.h / 2, 611.5);
});

test('iPad: retur fra smal visning starter der bildet slippes og ender i ruta ved siden av sidepanelet', () => {
  const { marginTop, marginBottom } = ipadRamme(32, 20, true, false);
  assert.equal(marginTop, 146);
  assert.equal(marginBottom, 38);
  const bilde = bildeRekt({ width: 800, height: 600 }, { x: 0, y: marginTop, w: 454, h: 1210 - marginTop - marginBottom });
  const slipp = draRekt(bilde, 5, 160, 0.9);
  assert.equal(slipp.x + slipp.w / 2, 232);
  assert.equal(slipp.y + slipp.h / 2, 819);
  const rute = { x: 302, y: 145, w: 150, h: 150 };
  assert.deepEqual(mellom(slipp, rute, 0), slipp);
  assert.deepEqual(mellom(slipp, rute, 1), rute);
});

test('sveip: nullstilt bevegelse ved aktivering beholder retningen', () => {
  assert.equal(starterNed(0, 352, 340, 0), true);
  assert.equal(starterNed(0, 328, 340, 0), false);
  assert.equal(starterNed(0, 340, 340, 900), true);
  assert.equal(starterNed(-12, 340, 340, 900), false);
});

test('info på iPhone fyller utsnittet uten å endre sideforholdet i vanlig visning', () => {
  const portrett = { width: 300, height: 400 };
  assert.deepEqual(fitSize(portrett, 390, 240, true), { w: 390, h: 520 });
  assert.deepEqual(fitSize(portrett, 390, 240), { w: 180, h: 240 });
});

test('bildeinfo følger draget og tar hensyn til retningen ved slipp', () => {
  assert.equal(lukkBildeinfo(32, 0, 460), false);
  assert.equal(lukkBildeinfo(24, 700, 460), true);
  assert.equal(lukkBildeinfo(110, 0, 460), true);
  assert.equal(lukkBildeinfo(110, -600, 460), false);
  assert.equal(lukkBildeinfo(-10, 1000, 460), false);
  assert.equal(lukkBildeinfo(50, 0, 200), true);
});

test('bildeinfo bruker bare delen av draget som går forbi toppen', () => {
  assert.equal(bildeinfoDrag(60, 0), 60);
  assert.equal(bildeinfoDrag(60, 90), 0);
  assert.equal(bildeinfoDrag(130, 90), 40);
  assert.equal(bildeinfoDrag(-20, 0), 0);
});

test('overgangen fyller utsnittet uten å strekke bildet i noen retning', () => {
  for (const [w, h] of [[402, 874], [402, 180], [512, 512], [253, 874]]) {
    const stor = { x: 0, y: 0, w, h };
    const liten = { x: 120, y: 450, w: 132, h: 132 };
    for (let i = 0; i <= 60; i++) {
      const r = mellom(stor, liten, i / 60);
      const s = flytSkala(r, w, h);
      assert.ok(Math.abs(s.x * w - r.w) < 1e-6 && Math.abs(s.y * h - r.h) < 1e-6);
      assert.ok(Math.abs(s.x * s.bildeX - s.y * s.bildeY) < 1e-6);
      assert.equal(Math.min(s.bildeX, s.bildeY), 1);
    }
  }
});

test('bildeinfo beholder utsnittet når sveipet fjærer over null', () => {
  const utsnitt = (402 + 64) / (402 * 1668 / 2388);
  for (const dy of [-1, -0.01, 0, 0.01, 1]) {
    assert.equal(visningsSkala(dy, 874, 1, utsnitt), utsnitt);
    assert.ok(Math.abs(visningsSkala(dy, 874, 0.5, utsnitt) - (1 + utsnitt) / 2) < 0.001);
    assert.equal(visningsSkala(dy, 874, 0, utsnitt), sveipSkala(dy, 874));
  }
});

test('video og Live: bla én side i begge retninger og bli innenfor listen', () => {
  assert.equal(nyMedieSide(1, 3, 360, -90, 0), 2);
  assert.equal(nyMedieSide(1, 3, 800, 120, 0), 0);
  assert.equal(nyMedieSide(1, 3, 800, -30, -650), 2);
  assert.equal(nyMedieSide(1, 3, 800, -30, 650), 1);
  assert.equal(nyMedieSide(1, 3, 360, 5, 750), 1);
  assert.equal(nyMedieSide(0, 3, 360, 200, 800), 0);
  assert.equal(nyMedieSide(2, 3, 360, -200, -800), 2);
});

test('bildezoom: jevn bevegelse fra miniatyren til en myk landing', () => {
  assert.equal(bildeKurve(0), 0);
  assert.equal(bildeKurve(1), 1);
  for (const hz of [60, 120]) {
    const n = Math.ceil(APNE_MS * hz / 1000);
    assert.ok(bildeKurve(1 / n) < 0.051);
    assert.ok(1 - bildeKurve(1 - 1 / n) < 0.015);
    for (let i = 1; i <= n; i++) {
      const steg = bildeKurve(i / n) - bildeKurve((i - 1) / n);
      assert.ok(steg > 0 && steg < 0.11);
    }
  }
});

test('et nytt trykk snur overgangen med kortere tid for kortere avstand', () => {
  assert.equal(restTid(200, 0), 0);
  assert.equal(restTid(200, 0.25), 100);
  assert.equal(restTid(200, 1), 200);
  assert.equal(restTid(200, 1.01), 200);
});
