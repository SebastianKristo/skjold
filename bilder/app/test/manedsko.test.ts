import { test } from 'node:test';
import assert from 'node:assert/strict';
import { manedskø } from '../src/manedsko.ts';

test('maks tre samtidige kall, ingen doble og synlig måned først', async () => {
  const kall: string[] = [], vist: string[] = [];
  const svar = new Map<string, () => void>();
  const kø = manedskø<string>((id) => new Promise((ok) => {
    kall.push(id);
    svar.set(id, () => ok(id));
  }), (_, verdi) => vist.push(verdi));
  kø.oppdater(['a', 'b', 'c', 'd', 'e', 'f']);
  kø.visVindu(['b', 'hoppet-forbi']);
  kø.visVindu(['e', 'e']);
  assert.deepEqual(kall, ['a', 'b', 'c']);
  svar.get('b')!();
  await new Promise(setImmediate);
  assert.deepEqual(kall, ['a', 'b', 'c', 'e']);
  kø.visVindu(['b']);
  svar.get('e')!();
  await new Promise(setImmediate);
  assert.deepEqual(kall, ['a', 'b', 'c', 'e', 'd']);
  kø.stopp();
  for (const ferdig of svar.values()) ferdig();
  await new Promise(setImmediate);
  assert.deepEqual(vist, ['b', 'e']);
  assert.equal(kall.length, 5);
});

test('en nettfeil blokkerer verken andre måneder eller et nytt forsøk etter pausen', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  let antall = 0;
  const vist: string[] = [];
  const kø = manedskø(async (id) => {
    if (id === 'a' && ++antall === 1) throw new Error('Frakoblet');
    return id;
  }, (id) => vist.push(id));
  kø.visVindu(['a', 'b']);
  await new Promise(setImmediate);
  kø.visVindu(['a']);
  assert.equal(antall, 1);
  t.mock.timers.tick(2001);
  kø.visVindu(['a']);
  await new Promise(setImmediate);
  assert.deepEqual(vist, ['b', 'a']);
});
