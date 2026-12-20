import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArtistLager } from '../src/artistLager.ts';

test('Album og artist deler ett oppslag, også ved raske trykk', async () => {
  const lager = new ArtistLager();
  const data = { id: 'a', name: 'A', albums: [], sourceId: 's' };
  const jobb = lager.hent('a', async () => data);
  assert.equal(lager.hent('a', () => assert.fail()), jobb);
  await jobb;
  assert.equal(lager.les('a'), data);
  lager.glem('a');
  assert.equal(lager.les('a'), undefined);
});

test('Et sent svar fra en annen innlogging eller bibliotekversjon legges ikke tilbake', async () => {
  const api = { serverUrl: 'server', token: 'a' };
  const lager = new ArtistLager().forBibliotek(api, 0);
  const last = async () => ({ id: 'a', name: 'A', albums: [], sourceId: 's' });
  const forrige = lager.hent('a', last);
  api.token = 'b';
  lager.forBibliotek(api, 0);
  await forrige;
  assert.equal(lager.les('a'), undefined);
  await lager.hent('a', last);
  assert.equal(lager.forBibliotek(api, 1).les('a'), undefined);
  await assert.rejects(lager.hent('a', async () => { throw Error('Nettfeil'); }));
  assert.equal((await lager.hent('a', last)).id, 'a');
});
