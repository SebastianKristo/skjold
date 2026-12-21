import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hentUtvalg } from '../src/velgAlle.ts';

test('Velg alle bruker lastede bilder og beholder rekkefølgen', async () => {
  const hentet: string[] = [];
  const bilder = await hentUtvalg([{ key: 'a' }, { key: 'b', assets: [{ id: 'b' }] }, { key: 'c' }], async key => {
    hentet.push(key);
    if (key === 'a') await Promise.resolve();
    return [{ id: key }];
  }, () => true);
  assert.deepEqual(hentet, ['a', 'c']);
  assert.deepEqual(bilder.map(b => b.id), ['a', 'b', 'c']);
});

test('Avbrutt valg gir ingen etterregistrerte bilder', async () => {
  let aktiv = true;
  const bilder = await hentUtvalg([{ key: 'a' }], async key => {
    aktiv = false;
    return [{ id: key }];
  }, () => aktiv);
  assert.deepEqual(bilder, []);
});

test('Feil i én måned avbryter hele valget', async () => {
  await assert.rejects(hentUtvalg([{ key: 'a', assets: [{ id: 'a' }] }, { key: 'b' }],
    async () => { throw new Error('Nettfeil'); }, () => true), /Nettfeil/);
});
