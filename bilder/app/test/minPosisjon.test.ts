import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finnMeg, kartutsnitt } from '../src/minPosisjon.ts';

const kilde = {
  tjenester: async () => true,
  tilgang: async () => ({ granted: true }),
  hent: async () => ({ coords: { latitude: 60, longitude: 10, accuracy: 10 } }),
};

test('Hvert trykk henter ny posisjon og et nytt kartutsnitt, også på samme sted', async () => {
  const a = await finnMeg(kilde);
  const b = await finnMeg(kilde);
  assert.ok(a && typeof a === 'object');
  assert.equal(a.latitude, 60);
  assert.equal(a.longitude, 10);
  assert.deepEqual(a, b);
  assert.notEqual(a, b);
  assert.ok(kartutsnitt({latitude: 60, longitude: 10, accuracy: 3000})!.latitudeDelta > a.latitudeDelta);
});

test('Ingen posisjonslesing uten tilgang, ved avskrudd GPS eller ugyldige data', async () => {
  let lest = false;
  const hent = async () => { lest = true; return kilde.hent(); };
  assert.equal(await finnMeg({...kilde, hent, tjenester: async () => false}), 'av');
  assert.equal(await finnMeg({...kilde, hent, tilgang: async () => ({granted:false})}), 'nektet');
  assert.equal(lest, false);
  assert.equal(await finnMeg({...kilde, hent: () => new Promise<never>(() => {})}, 5), null);
  assert.equal(kartutsnitt({latitude: NaN, longitude: 10, accuracy: null}), null);
});
