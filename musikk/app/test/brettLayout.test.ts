import test from 'node:test';
import assert from 'node:assert/strict';
import { sokTopp, albumRutenett, androidBakSpiller, nettspillerLayout, miniSveip, podkastKort, koOvergang, podkastOmslag, panelRom, androidFaneSti, androidLayout, faneVisning, quickGrid } from '../src/brettLayout.ts';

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
  assert.equal(panelRom(1210, true, [b,a], 'a'), a);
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

test('Køovergangen lander i minispilleren på iPhone og Android', () => {
  for (const [w, h, innhold, omslag, senter] of [[402, 874, 874, 354, 260], [360, 800, 800, 312, 236], [320, 568, 730, 248, 192]]) {
    const rad = w === 402 ? 126 : 92;
    const k = koOvergang(w, h, innhold, omslag, senter, rad);
    assert.equal(k.skille - k.koStopp, rad);
    assert.ok(k.slutt <= k.koStopp);
    for (const andel of [0, 0.25, 0.5, 0.75, 1]) {
      const nedreKant = senter + k.y * andel + omslag / 2 * (1 + (k.skala - 1) * andel);
      assert.ok(nedreKant <= senter + omslag / 2 + 0.001);
    }
    assert.equal(k.start, innhold - h);
    assert.ok(k.start < k.slutt && k.slutt < k.skille);
    assert.equal(w / 2 + k.x, 40);
    assert.ok(Math.abs(senter + k.y - k.slutt - 30) < 0.001);
    assert.ok(Math.abs(omslag * k.skala - 48) < 0.001);
  }
});

test('Podkastkort på Fold bruker innholdsbredden og beholder ytterskjermen', () => {
  assert.deepEqual(podkastKort(400, false, false), { cardW: 248, contW: 344, size: 140 });
  assert.deepEqual(podkastKort(1200, false, true), { cardW: 320, contW: 420, size: 180 });
  for (const width of [600, 750, 820, 1100]) {
    const { contentWidth } = androidLayout(width, 820, 0, 0, false);
    const { cardW, contW } = podkastKort(contentWidth, true, false);
    assert.ok(cardW >= 208 && cardW <= 224);
    assert.ok(cardW * 2 + 14 + 32 <= contentWidth);
    assert.ok(contW <= 360);
  }
});

test('minispilleren viser Fjern ved halvt sveip og lukker ved helt sveip', () => {
  for (const bredde of [320, 360, 540, 820]) {
    assert.equal(miniSveip(-30, 0, bredde, false), 'lukk');
    assert.equal(miniSveip(-bredde / 2, 8, bredde, false), 'vis');
    assert.equal(miniSveip(-bredde * 0.8, 0, bredde, false), 'fjern');
    assert.equal(miniSveip(45, 0, bredde, true), 'lukk');
    assert.equal(miniSveip(-8, 3, bredde, true), 'vis');
    assert.equal(miniSveip(-bredde, bredde, bredde, false), 'lukk');
    assert.equal(miniSveip(-bredde * 0.7, 0, bredde, true), 'fjern');
  }
});

test('Nettspilleren har plass til både omslag og kø med åpent eller lukket bibliotek', () => {
  for (const vindu of [900, 905, 1024, 1164, 1280, 1360, 1512, 1920]) {
    for (const side of [344, 16]) {
      const bredde = vindu - side;
      const { kant, mellom, ko, omslag } = nettspillerLayout(bredde, 490);
      assert.ok(ko >= 300 && ko <= 460);
      assert.ok(omslag >= 200 && omslag <= 490);
      assert.ok(2 * kant + mellom + ko + omslag <= bredde);
    }
  }
});

test('Android beholder fanen under spilleren og oppdaterer ved reelle bytter', () => {
  let side = '/';
  for (const sti of ['/', '/library', '/podcasts', '/skjold', '/search', '/playlist/12']) {
    side = androidBakSpiller(sti, side);
    assert.equal(androidBakSpiller('/player', side), sti);
    assert.equal(androidBakSpiller(sti, side), sti);
  }
});

test('iPad fordeler album i hele rader og beholder små episodekort', () => {
  for (const width of [320, 565, 834, 1210, 1366]) {
    const { kolonner, size, gap } = albumRutenett(width);
    const rest = width - 32 - kolonner * size - (kolonner - 1) * gap;
    assert.ok(rest >= 0 && rest < kolonner);
    assert.equal(podkastKort(width, false, true, true).cardW, 231);
  }
  assert.equal(albumRutenett(1210).kolonner, 6);
});

test('iPad-søket holder plassen før og etter at fanene måles', () => {
  assert.equal(sokTopp(24, 24, true), sokTopp(88, 24, true));
  assert.equal(sokTopp(100, 24, true), 106);
  assert.equal(sokTopp(59, 59, false), 65);
});

test('iPad har plass til omslag og tittel også i smale vinduer', async () => {
  const { padSpillerLayout } = await import('../src/brettLayout.ts');
  for (const width of [320, 375, 390, 500, 559, 560, 600, 768, 1024, 1440]) {
    const { bredde, kompakt, smal } = padSpillerLayout(width);
    const knapper = smal ? 3 : kompakt ? 5 : 8;
    assert.ok(bredde - knapper * 42 - 20 - 24 - 42 - 12 >= 40);
    assert.ok(bredde <= width - 40);
    assert.equal(kompakt, width < 560);
  }
});

test('Android markerer Hjem på Nytt og sjanger også med sidemeny', async () => {
  const { androidAktivFane } = await import('../src/brettLayout.ts');
  assert.equal(androidAktivFane('/new', -1), 0);
  assert.equal(androidAktivFane('/genre/rock', -1), 0);
  assert.equal(androidAktivFane('/search', 4), 4);
  assert.equal(androidAktivFane('/settings', -1), -1);
});
