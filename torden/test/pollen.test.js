'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lagKilder } = require('../src/kilder');
test('Pollen skiller null, null konsentrasjon og reelle artsverdier', async () => {
  const k = lagKilder({ env: {}, henter: { json: async url => {
    assert.match(url, /^https:\/\/air-quality-api\.open-meteo\.com\//);
    assert.match(url, /grass_pollen/);
    return { data: { current: { time: 123, grass_pollen: 0, birch_pollen: 12, ragweed_pollen: null, olive_pollen: -1 } }, gammel: true };
  } } });
  const r = await k.pollen(59.123456, 10.321);
  assert.equal(r.pollen.grass, 0); assert.equal(r.pollen.birch, 12);
  assert.equal(r.pollen.ragweed, null); assert.equal(r.pollen.olive, null);
  assert.equal(r.gammel, true); assert.equal(r.tid, 123000);
});
test('Ingen pollenprognose er ukjent, ikke nullkonsentrasjon', async () => {
  const k = lagKilder({ env: {}, henter: { json: async () => ({ data: { current: {} } }) } });
  assert.equal((await k.pollen(59, 10)).pollen, null);
});
