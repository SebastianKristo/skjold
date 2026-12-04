import test from 'node:test';
import assert from 'node:assert/strict';
import { segments, normalize, moveBlock, resize, emptyColumns, MAX_COLS } from '../src/columns.js';

const B = (...ids) => ids.map(id => ({ id, type: 'p', text: id }));
const ids = bl => bl.map(b => b.id + (b.cg ? `@${b.ci}` : '')).join(' ');
let n = 0; const g = () => 'g' + (++n);

test('dra til høyre kant lager to kolonner', () => {
  const bl = moveBlock(B('a', 'b', 'c'), 2, { i: 0, where: 'right' }, g);
  assert.equal(ids(bl), 'a@0 c@1 b');
  const s = segments(bl);
  assert.equal(s[0].kind, 'cols');
  assert.deepEqual(s[0].cols, [[0], [1]]);
  assert.deepEqual(s[0].widths, [0.5, 0.5]);
});

test('dra til venstre kant legger blokken først', () => {
  assert.equal(ids(moveBlock(B('a', 'b'), 1, { i: 0, where: 'left' }, g)), 'b@0 a@1');
});

test('ny kolonne midt i en gruppe skyver de andre', () => {
  let bl = moveBlock(B('a', 'b', 'c'), 1, { i: 0, where: 'right' }, g); // a@0 b@1 c
  bl = moveBlock(bl, 2, { i: 0, where: 'right' }, g);                    // a@0 c@1 b@2
  assert.equal(ids(bl), 'a@0 c@1 b@2');
});

test('over/under i en kolonne blir med i kolonnen', () => {
  let bl = moveBlock(B('a', 'b', 'c'), 1, { i: 0, where: 'right' }, g); // a@0 b@1 c
  bl = moveBlock(bl, 2, { i: 1, where: 'below' }, g);
  assert.equal(ids(bl), 'a@0 b@1 c@1');
  assert.deepEqual(segments(bl)[0].cols, [[0], [1, 2]]);
});

test('tom kolonne forsvinner, og én kolonne løses opp', () => {
  let bl = moveBlock(B('a', 'b', 'c'), 1, { i: 0, where: 'right' }, g); // a@0 b@1 c
  bl = moveBlock(bl, 1, { i: 2, where: 'below' }, g);                    // b ut av kolonnen
  assert.equal(ids(bl), 'a c b');
  assert.ok(bl.every(b => !('cg' in b) && !('ci' in b)));
});

test('blokk kan dras ut nederst på siden', () => {
  let bl = moveBlock(B('a', 'b', 'c'), 1, { i: 0, where: 'right' }, g);
  bl = moveBlock(bl, 0, { end: true }, g);
  assert.equal(ids(bl), 'b c a');
});

test('høyst fem kolonner', () => {
  let bl = B('a', 'b', 'c', 'd', 'e', 'f');
  for (let k = 1; k < 6; k++) bl = moveBlock(bl, bl.findIndex(b => b.id === 'abcdef'[k]), { i: bl.findIndex(b => b.id === 'abcdef'[k - 1]), where: 'right' }, g);
  const s = segments(bl).find(x => x.kind === 'cols');
  assert.equal(s.cols.length, MAX_COLS);
  assert.equal(bl.length, 6);
});

test('bredden justeres, og summen er alltid 1', () => {
  let bl = moveBlock(B('a', 'b', 'c'), 1, { i: 0, where: 'right' }, g);
  const grp = bl[0].cg;
  bl = resize(bl, grp, 0, 0.2);
  const w = segments(bl)[0].widths;
  assert.ok(Math.abs(w[0] - 0.7) < 0.01 && Math.abs(w[0] + w[1] - 1) < 1e-9);
  bl = resize(bl, grp, 0, 5);
  assert.ok(segments(bl)[0].widths[1] >= 0.079);
});

test('normalize samler en gruppe som er splittet, og lar resten være', () => {
  const bl = normalize([{ id: 'a', cg: 'x', ci: 0 }, { id: 'm' }, { id: 'b', cg: 'x', ci: 3 }]);
  assert.equal(ids(bl), 'a@0 b@1 m');
  const plain = B('a', 'b');
  assert.deepEqual(normalize(plain), plain);
});

test('/kolonner lager 2–5 tomme kolonner', () => {
  let k = 0;
  assert.equal(emptyColumns(3, () => 'n' + k++, 'g').map(b => b.ci).join(), '0,1,2');
  assert.equal(emptyColumns(9, () => 'n' + k++, 'g').length, 5);
});
