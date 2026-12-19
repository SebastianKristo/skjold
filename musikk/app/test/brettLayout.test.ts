import test from 'node:test';
import assert from 'node:assert/strict';
import { podkastOmslag, panelRom, androidFaneSti, androidLayout, faneVisning, padPanel, quickGrid } from '../src/brettLayout.ts';

test('Fold har tre rader med tre omslag på begge skjermer', () => {
  for (const width of [320, 411, 599, 600, 750, 832, 899]) {
    const { navHeight, contentWidth } = androidLayout(width, 8, 4, false);
    assert.equal(navHeight, 68);
    assert.equal(contentWidth + 12, width);
    const grid = quickGrid(contentWidth, true, false);
    assert.equal(grid.rowsPer, 3);
    assert.equal(grid.pageWidth, grid.tile * 3 + grid.gap * 2);
    assert.ok(grid.pageWidth + 32 <= contentWidth);
    assert.ok(grid.pageWidth + 35 > contentWidth);
  }
  assert.equal(quickGrid(980, false, true).rowsPer, 2);
});

test('Åpen Skjold-enhet får hele innholdet på Fold', () => {
  const { navHeight, contentWidth } = androidLayout(750, 10, 5, true);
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
