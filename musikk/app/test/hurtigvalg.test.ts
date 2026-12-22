import test from 'node:test';
import assert from 'node:assert/strict';
import { fyllRuter, sangnøkkel } from '../src/hurtigvalg.ts';
import { bibliotekRute } from '../src/brettLayout.ts';

test('skjuling fyller samme rute også etter gjentatte valg uten dubletter', () => {
  const [a,b,c,d,e] = Array.from('abcde', id => ({ id, title: id, artist: 'band' }));
  const reserve = [a,{ ...b, id: 'kopi' },d,e];
  const skjult = new Set([sangnøkkel(b)]);
  assert.deepEqual(fyllRuter([a,b,c], reserve, skjult), [a,d,c]);
  skjult.add(sangnøkkel(d));
  assert.deepEqual(fyllRuter([a,b,c], reserve, skjult), [a,e,c]);
  skjult.add(sangnøkkel(e));
  assert.deepEqual(fyllRuter([a,b,c], reserve, skjult), [a,c]);
});

test('biblioteket fyller smale skjermer og Fold etter fradrag for sidemeny', () => {
  for (const width of [280, 320, 345.5, 411, 540, 680, 812]) {
    const count = width < 540 ? 3 : 5;
    const rest = width - 32 - 12 * (count - 1) - bibliotekRute(width, count === 5) * count;
    assert.ok(rest >= 0 && rest < count);
  }
});
