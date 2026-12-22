import test from 'node:test';
import assert from 'node:assert/strict';
import { flyttListe, mangler } from '../src/spillelisteValg.ts';

test('Slå sammen beholder originalene og kan fortsette etter avbrudd uten duplikater', () => {
  const fra = ['1','3','2','3'].map(id => ({ id }));
  const til = [{ id: '1' }];
  assert.deepEqual(mangler(fra, til), [{ id: '3' }, { id: '2' }]);
  assert.deepEqual(mangler(fra, [...til, { id: '3' }]), [{ id: '2' }]);
  assert.equal(fra.length, 4);
  assert.equal(til.length, 1);
});

test('Flytt gir valgt plass både opp og ned', () => {
  assert.deepEqual(flyttListe(['1','2','3'], '1', 2), ['2','3','1']);
  assert.deepEqual(flyttListe(['1','2','3'], '3', 0), ['3','1','2']);
});
