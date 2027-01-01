import test from 'node:test';
import assert from 'node:assert/strict';
import { nesteOmslag, Omslagsminne } from '../src/omslagsminne.ts';
import { flyttForslag, sokeforslag } from '../src/sokeforslag.ts';

test('Neste omslag følger faktisk kø og gjentakelse', () => {
  const queue = ['c','a','b','b'].map(coverId => ({ coverId }));
  const finn = (index: number, repeat = 'none') => nesteOmslag({ queue, index, repeat });
  assert.equal(finn(0), 'a');
  assert.equal(finn(1, 'single'), undefined);
  assert.equal(finn(2), undefined);
  assert.equal(finn(3), undefined);
  assert.equal(finn(3, 'all'), 'c');
  assert.equal(finn(-1), undefined);
});

test('Bildeminnet slipper det minst nylig brukte bildet først', () => {
  const m = new Omslagsminne<number>(10);
  m.legg('a', 1, 5); m.legg('b', 2, 5);
  assert.equal(m.les('a'), 1);
  m.legg('c', 3, 4);
  assert.equal(m.les('b'), undefined);
  m.legg('c', 4, 5);
  m.legg('stor', 5, 11);
  assert.equal(m.les('stor'), undefined);
  assert.equal(m.les('a'), 1);
  assert.equal(m.les('c'), 4);
  m.tom();
  assert.equal(m.les('a'), undefined);
});

test('Høyst tolv små forhåndslastede omslag', () => {
  const m = new Omslagsminne<number>();
  for (let i = 0; i < 13; i++) m.legg(String(i), i, 1);
  assert.equal(m.les('0'), undefined);
  assert.equal(m.les('1'), 1);
});

test('Forslag forener treff og historikk uten gjentakelser', () => {
  assert.deepEqual(sokeforslag('ole', ['Ole Paus', 'Ole'], ['ole paus', 'Ole Brum', 'Jazz']), ['Ole Paus', 'Ole Brum']);
  assert.equal(sokeforslag('', [], 'abcdefg'.split('')).length, 6);
});

test('Piltastene går begge veier med omløp og tåler tom liste', () => {
  assert.equal(flyttForslag(-1, 3, true), 0);
  assert.equal(flyttForslag(-1, 3, false), 2);
  assert.equal(flyttForslag(2, 3, true), 0);
  assert.equal(flyttForslag(0, 3, false), 2);
  assert.equal(flyttForslag(0, 0, true), -1);
});
