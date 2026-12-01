// Kjør med `npm test` (Node fjerner TypeScript-typene selv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_NEXT_LIMIT,
  autoNextChain,
  autoNextMode,
  noteAutoAdvance,
  noteItemStarted,
  noteUserInput,
  resetAutoNext,
} from '../src/player/autoNext.ts';

/** Én episode som starter av seg selv: nedtellingen når 0, og spilleren starter den. */
function autoStart(id: string) {
  noteAutoAdvance(id);
  noteItemStarted(id);
}

test('teller ned de første episodene, så bare «Spill av neste»', () => {
  resetAutoNext();
  assert.equal(AUTO_NEXT_LIMIT, 3);
  const modes: string[] = [];
  for (let i = 1; i <= 4; i++) {
    modes.push(autoNextMode({ autoPlayNext: true, follower: false }));
    if (modes.at(-1) === 'countdown') autoStart(`ep${i}`);
  }
  assert.deepEqual(modes, ['countdown', 'countdown', 'countdown', 'manual']);
  assert.equal(autoNextChain(), 3);
});

test('noe aktivt fra brukeren nullstiller telleren', () => {
  resetAutoNext();
  autoStart('a');
  autoStart('b');
  autoStart('c');
  assert.equal(autoNextMode({ autoPlayNext: true, follower: false }), 'manual');
  noteUserInput();
  assert.equal(autoNextChain(), 0);
  assert.equal(autoNextMode({ autoPlayNext: true, follower: false }), 'countdown');
});

test('noe brukeren starter selv fra appen nullstiller telleren', () => {
  resetAutoNext();
  autoStart('a');
  autoStart('b');
  noteItemStarted('film');
  assert.equal(autoNextChain(), 0);
});

test('telleren overlever episodebyttet når neste starter av seg selv', () => {
  resetAutoNext();
  noteAutoAdvance('b');
  noteItemStarted('b');
  noteAutoAdvance('c');
  noteItemStarted('c');
  assert.equal(autoNextChain(), 2);
});

test('valget av og følgere i «Se sammen» teller aldri ned', () => {
  resetAutoNext();
  assert.equal(autoNextMode({ autoPlayNext: false, follower: false }), 'off');
  assert.equal(autoNextMode({ autoPlayNext: true, follower: true }), 'off');
  assert.equal(autoNextMode({ autoPlayNext: true, follower: false, chain: 5 }), 'manual');
});
