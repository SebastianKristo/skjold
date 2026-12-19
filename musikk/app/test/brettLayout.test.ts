import test from 'node:test';
import assert from 'node:assert/strict';
import { androidFaneSti, androidLayout, padPanel, quickGrid } from '../src/brettLayout.ts';

test('Fold har tre rader med tre omslag på begge skjermer', () => {
  for (const width of [320, 411, 599, 600, 750, 832, 899]) {
    const { rail, contentWidth } = androidLayout(width, 8, 4, false);
    assert.equal(rail, width >= 600);
    assert.equal(contentWidth + (rail ? 96 : 0) + 12, width);
    const grid = quickGrid(contentWidth, true, false);
    assert.equal(grid.rowsPer, 3);
    assert.equal(grid.pageWidth, grid.tile * 3 + grid.gap * 2);
    assert.ok(grid.pageWidth + 32 <= contentWidth);
    assert.ok(grid.pageWidth + 35 > contentWidth);
  }
  assert.equal(quickGrid(980, false, true).rowsPer, 2);
});

test('Åpen Skjold-enhet får hele innholdet på Fold', () => {
  const { rail, contentWidth } = androidLayout(750, 10, 5, true);
  assert.equal(rail, false);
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
