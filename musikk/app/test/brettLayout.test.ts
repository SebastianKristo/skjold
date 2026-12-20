import test from 'node:test';
import assert from 'node:assert/strict';
import { podkastOmslag, panelRom, androidFaneSti, androidLayout, faneVisning, padPanel, quickGrid } from '../src/brettLayout.ts';

test('Fold viser to kompakte rader på innsiden og 3 × 3 på fronten', () => {
  for (const [width, columns] of [[320, 3], [411, 3], [599, 3], [600, 4], [750, 5], [832, 6], [899, 6]] as const) {
    const { navHeight, contentWidth, railWidth } = androidLayout(width, 900, 8, 4, false);
    assert.equal(railWidth, width >= 600 ? 96 : 0);
    assert.equal(navHeight, width >= 600 ? 0 : 68);
    assert.equal(contentWidth + railWidth + 12, width);
    const grid = quickGrid(contentWidth, true, railWidth > 0);
    assert.equal(grid.rowsPer, railWidth ? 2 : 3);
    assert.equal(grid.columns, columns);
    if (railWidth) assert.ok(grid.tile * 2 + grid.gap < 280);
    assert.equal(grid.pageWidth, grid.tile * grid.columns + grid.gap * (grid.columns - 1));
    assert.ok(grid.pageWidth + 32 <= contentWidth);
    assert.ok(grid.pageWidth + 32 + grid.columns > contentWidth);
  }
  assert.equal(quickGrid(980, false, true).rowsPer, 2);
});

test('Åpen Skjold-enhet får hele innholdet på Fold', () => {
  const { navHeight, contentWidth } = androidLayout(750, 800, 10, 5, true);
  assert.equal(navHeight, 0);
  assert.equal(contentWidth, 735);
});

test('iPad har plass til innhold ved siden av menyen og gir tilbake bredden ved lukking', () => {
  assert.equal(padPanel(1210, true), 290);
  assert.equal(padPanel(1210, false), 0);
  assert.equal(padPanel(540, true), 0);
  assert.ok(768 - padPanel(768, true) >= 540);
});

test('Fold bruker samme fanegruppe ved gjentatte bytter og lar undersider være i fred', () => {
  const stier = ['/skjold', '/podcasts', '/skjold', '/library', '/podcasts', '/skjold', '/', '/search'];
  assert.deepEqual(stier.map(androidFaneSti), [
    '/(skjold)/skjold', '/(podcasts)/podcasts', '/(skjold)/skjold', '/(library)/library',
    '/(podcasts)/podcasts', '/(skjold)/skjold', '/(home)', '/(search)/search',
  ]);
  assert.equal(androidFaneSti('/album/123'), '/album/123');
});

test('iPad viser aktivt rom ved siden av listen og beholder valgt rom ved oppdatering', () => {
  const a = { vert: 'a', status: { pa: true, spiller: false } };
  const b = { vert: 'b', status: { pa: true, spiller: true } };
  assert.equal(panelRom(1210, true, [a,b], ''), b);
  assert.equal(panelRom(1210 - padPanel(1210, true), true, [b,a], 'a'), a);
  assert.equal(panelRom(920, true, [b], 'a'), b);
  assert.equal(panelRom(768, true, [a], ''), undefined);
  assert.equal(panelRom(1210, false, [a], ''), undefined);
  assert.equal(panelRom(1210, true, [], ''), undefined);
});

test('podkastspilleren gir plass til introknappen og bunnraden på iPhone', () => {
  const plass = 874 - 62 - 6 - 44 - 34 - 12;
  const vanlig = podkastOmslag(354, plass, 335);
  const intro = podkastOmslag(354, plass, 371);
  assert.ok(intro < vanlig);
  assert.ok(intro + 24 + 371 <= plass);
  assert.equal(podkastOmslag(354, 860, 371), 354);
});

test('Flytende Android-meny tilpasser etikettene til plassen', () => {
  assert.equal(faneVisning(300, 1), 'ikoner');
  assert.equal(faneVisning(340, 1), 'kompakt');
  assert.equal(faneVisning(350, 1), 'tekst');
  assert.equal(faneVisning(520, 1), 'tekst');
  assert.equal(faneVisning(520, 2), 'kompakt');
  assert.equal(faneVisning(340, 2), 'ikoner');
});

test('Ytterskjerm og vanlig mobil beholder flytende faner ved rotasjon', () => {
  for (const [w, h] of [[360, 840], [840, 360], [915, 412], [800, 599]]) {
    assert.deepEqual(androidLayout(w, h, 0, 0, false), { railWidth: 0, contentWidth: w, navHeight: 68 });
  }
  assert.deepEqual(androidLayout(840, 600, 10, 4, false), { railWidth: 96, contentWidth: 730, navHeight: 0 });
});
