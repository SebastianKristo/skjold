import assert from 'node:assert/strict';
import test from 'node:test';
import { lagForhaand, ytId } from '../src/forhaand.ts';

const sang = (id: string, mer = {}) => ({ kind: 'song', url: `https://music.youtube.com/watch?v=${id}`, ...mer });
const id = (n: number) => String(n).padStart(11, 'a');

test('sangene gjøres klare to om gangen, og aldri de du har selv', () => {
  const f = lagForhaand();
  const treff = [sang('bbbbbbbbbbb', { have: true }), { kind: 'album', url: 'https://music.youtube.com/playlist?list=PLx' }, sang(id(1)), sang(id(1)), ...[2, 3, 4, 5, 6, 7, 8].map((n) => sang(id(n)))];
  assert.deepEqual(f.velg(treff), [id(1), id(2)]);
  assert.deepEqual(f.velg(treff), [id(3), id(4)]);
  // Aldri flere enn de fire øverste: for mange oppslag kan få YouTube til å bremse serveren.
  assert.deepEqual(f.velg(treff), []);
});

test('samme sang hentes på nytt først etter en halvtime', () => {
  let t = 0;
  const f = lagForhaand(() => t);
  assert.equal(f.velg([sang(id(1))]).length, 1);
  assert.equal(f.velg([sang(id(1))]).length, 0);
  t = 31 * 60_000;
  assert.equal(f.velg([sang(id(1))]).length, 1);
});

test('ytId leser bare gyldige sanglenker', () => {
  assert.equal(ytId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x'), 'dQw4w9WgXcQ');
  assert.equal(ytId('https://music.youtube.com/playlist?list=PLabc'), undefined);
});
