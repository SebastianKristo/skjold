// Tester for utformingen av rutenettet på nettbrett (dag/uke/måned, utvalgte bilder) og årsskrubberen. Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grupperBilder, gruppeNokkel, periodeEtikett, planHoyde, radplan, ukeEtikett, ukeStart, velgUtvalgte } from '../src/utforming.ts';
import { merkeVedRull, rullFraSpor, skrubberPiller, sporFraRull } from '../src/aarsfelt.ts';

const t = (d: string) => `${d}T12:00:00`; // lokal tid midt på dagen

test('utforming: nøkkel for dag, uke (mandag) og måned', () => {
  assert.equal(gruppeNokkel(t('2025-12-04'), 'dag'), '2025-12-04');
  assert.equal(gruppeNokkel(t('2025-12-04'), 'uke'), '2025-12-01', 'torsdag → mandag samme uke');
  assert.equal(gruppeNokkel(t('2025-12-07'), 'uke'), '2025-12-01', 'søndag hører til uka før');
  assert.equal(gruppeNokkel(t('2025-12-08'), 'uke'), '2025-12-08');
  assert.equal(gruppeNokkel(t('2026-01-02'), 'uke'), '2025-12-29', 'uka går over nyttår');
  assert.equal(gruppeNokkel(t('2025-12-31'), 'maned'), '2025-12');
  assert.equal(ukeStart(new Date(2025, 11, 1)).getDate(), 1, 'mandag er sin egen start');
});

test('utforming: etiketter på norsk', () => {
  assert.equal(ukeEtikett(new Date(2025, 11, 1)), '1.–7. des. 2025');
  assert.equal(ukeEtikett(new Date(2025, 8, 29)), '29. sep.–5. okt. 2025');
  assert.equal(ukeEtikett(new Date(2025, 11, 29)), '29. des. 2025–4. jan. 2026');
  assert.equal(periodeEtikett('2025-12-04', 'dag'), 'tor. 4. des. 2025');
  assert.equal(periodeEtikett('2025-12-08', 'uke'), '8.–14. des. 2025');
  assert.equal(periodeEtikett('2025-12', 'maned'), 'desember 2025');
});

test('utforming: grupperer bilder som står etter hverandre', () => {
  const bilder = ['2025-12-09', '2025-12-08', '2025-12-07', '2025-12-01', '2025-11-30'].map((d, i) => ({ id: String(i), takenAt: t(d) }));
  assert.deepEqual(grupperBilder(bilder, 'dag').map((g) => g.items.length), [1, 1, 1, 1, 1]);
  const uker = grupperBilder(bilder, 'uke');
  assert.deepEqual(uker.map((g) => [g.key, g.items.length]), [['2025-12-08', 2], ['2025-12-01', 2], ['2025-11-24', 1]]);
  assert.equal(uker[1].label, '1.–7. des. 2025');
  assert.deepEqual(grupperBilder(bilder, 'maned').map((g) => [g.label, g.items.length]), [['desember 2025', 4], ['november 2025', 1]]);
});

test('utforming: utvalgte bilder er favoritter, ellers ett liggende bilde per tredje rad', () => {
  const mk = (i: number, extra: object = {}) => ({ id: `b${i}`, type: 'image', width: 3, height: 4, ...extra });
  const items = Array.from({ length: 30 }, (_, i) => mk(i));
  items[3] = mk(3, { isFavorite: true });
  items[20] = mk(20, { width: 4, height: 3 });
  const u = velgUtvalgte(items, 5); // vindu på 15
  assert.ok(u.has('b3'), 'favoritten');
  assert.ok(u.has('b20'), 'liggende bilde i andre vindu');
  assert.equal(u.size, 2);
  assert.equal(velgUtvalgte(items, 3).size, 0, 'for få kolonner');
  assert.equal(velgUtvalgte([mk(0, { type: 'video', isFavorite: true })], 5).size, 0, 'videoer blir ikke store');
});

test('utforming: radplan lager blokker med stor rute og små ved siden av', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ id: `b${i}` }));
  const plan = radplan(items, 5, new Set(['b2', 'b14']));
  // Første blokk: b2 stor (til venstre), 6 små (2 × 3). Så b14 i neste vindu, til høyre.
  assert.equal(plan[0].type, 'blokk');
  if (plan[0].type === 'blokk') {
    assert.equal(plan[0].stor.id, 'b2');
    assert.equal(plan[0].side, 'v');
    assert.deepEqual(plan[0].sma.map((a) => a.id), ['b0', 'b1', 'b3', 'b4', 'b5', 'b6']);
  }
  const alle = plan.flatMap((p) => (p.type === 'rad' ? p.items : [p.stor, ...p.sma])).map((a) => a.id).sort();
  assert.deepEqual(alle, items.map((a) => a.id).sort(), 'alle bildene er med, én gang');
  const blokk2 = plan.find((p, i) => i > 0 && p.type === 'blokk');
  assert.ok(blokk2 && blokk2.type === 'blokk' && blokk2.side === 'h', 'annenhver side');
  assert.equal(plan.reduce((n, p) => n + planHoyde(p), 0), 2 + 1 + 2 + 0 + Math.ceil((20 - 7 - 5 - 7) / 5), 'høyden i ruter');
  assert.deepEqual(radplan(items, 5, new Set()).map((p) => p.type), ['rad', 'rad', 'rad', 'rad'], 'uten utvalgte: vanlige rader');
});

test('årsskrubber: sporet og rulleposisjonen følger hverandre', () => {
  assert.equal(sporFraRull(500, 400, 1000), 200);
  assert.equal(sporFraRull(-50, 400, 1000), 0);
  assert.equal(sporFraRull(5000, 400, 1000), 400);
  assert.equal(rullFraSpor(200, 400, 1000), 500);
  assert.equal(rullFraSpor(900, 400, 1000), 1000);
  assert.equal(sporFraRull(10, 400, 0), 0, 'ingenting å rulle');
});

test('årsskrubber: én pille per år, uten kollisjon, og ikke under måneden du er i', () => {
  const merker = [
    { key: '2026-01', y: 0, year: '2026', label: 'jan. 2026' },
    { key: '2025-12', y: 100, year: '2025', label: 'des. 2025' },
    { key: '2025-06', y: 110, year: '2025', label: 'juni 2025' },
    { key: '2024-05', y: 130, year: '2024', label: 'mai 2024' },
    { key: '2023-01', y: 800, year: '2023', label: 'jan. 2023' },
    { key: '2020-01', y: 1000, year: '2020', label: 'jan. 2020' },
  ];
  const p = skrubberPiller(merker, 500, 1000, 30);
  assert.deepEqual(p.map((x) => x.year), ['2026', '2025', '2023', '2020'], '2024 ligger for nær 2025');
  assert.equal(p[1].pos, 50);
  const uten = skrubberPiller(merker, 500, 1000, 30, 400, 60);
  assert.ok(!uten.some((x) => x.year === '2023'), 'pillen for måneden dekker 2023');
  assert.equal(merkeVedRull(merker, 120)?.key, '2025-06');
  assert.equal(merkeVedRull(merker, -10)?.key, '2026-01');
});
