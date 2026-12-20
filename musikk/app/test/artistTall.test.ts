import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artistPublikum } from '../src/artistTall.ts';

test('Artistens månedlige publikum skilles fra antall avspillinger', () => {
  for (const tekst of ['103 mill. månedlig målgruppe', '103 mill. månedlige lyttere', '103M monthly audience']) {
    assert.equal(artistPublikum(tekst), '103 mill. lyttere og seere per måned');
  }
  assert.equal(artistPublikum('1.5M monthly listeners'), '1,5 mill. lyttere og seere per måned');
  assert.equal(artistPublikum('1,2 mrd. avspillinger'), '1,2 mrd. avspillinger');
  assert.equal(artistPublikum(), undefined);
});
