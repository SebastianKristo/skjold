// Tester for filmstripen i visningen (bredde, skyving og hvilken miniatyr som står i midten). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aktivBredde, naermeste, stripeStart, stripeAvstand, stripeSkift } from '../src/components/visning/filmstripeLogikk.ts';

const W = 30, GAP = 2, STEG = W + GAP, E = 14;

/** Mellomrommet mellom rute i og i + 1 når midten står på s. */
function mellomrom(i: number, s: number) {
  const t = (k: number) => Math.max(0, 1 - Math.abs(k - s));
  const hoyre = (k: number) => k * STEG + W / 2 + aktivBredde(t(k), W, E) / 2 + stripeSkift(k, s, E);
  const venstre = (k: number) => k * STEG + W / 2 - aktivBredde(t(k), W, E) / 2 + stripeSkift(k, s, E);
  return venstre(i + 1) - hoyre(i);
}

test('filmstripe: midten er bredest, naboene smale', () => {
  assert.equal(aktivBredde(1, W, E), 44);
  assert.equal(aktivBredde(0, W, E), 30);
  assert.equal(aktivBredde(0.5, W, E), 37);
  assert.equal(aktivBredde(3, W, E), 44, 'aldri bredere enn W + ekstra');
});

test('filmstripe: naboene skyves unna, og mellomrommet er det samme hele veien', () => {
  assert.equal(stripeSkift(5, 5, E), 0, 'midten står stille');
  assert.equal(stripeSkift(6, 5, E), 7);
  assert.equal(stripeSkift(4, 5, E), -7);
  assert.equal(stripeSkift(9, 5, E), 7);
  for (const s of [5, 5.25, 5.5, 5.9, 6]) {
    for (let i = 2; i < 9; i++) assert.ok(Math.abs(mellomrom(i, s) - GAP) < 1e-9, `mellomrom ${i} ved ${s}`);
  }
});

test('filmstripe: nærmeste miniatyr', () => {
  assert.equal(naermeste(0, STEG, 10), 0);
  assert.equal(naermeste(STEG * 3.4, STEG, 10), 3);
  assert.equal(naermeste(STEG * 3.6, STEG, 10), 4);
  assert.equal(naermeste(-50, STEG, 10), 0);
  assert.equal(naermeste(STEG * 40, STEG, 10), 9);
  assert.equal(naermeste(100, STEG, 0), 0);
});

test('filmstripen beholder forskyvningen også når fjerne ruter står i ro', () => {
  for (const i of [0, 1, 100, 16450]) {
    for (let j = -80; j <= 80; j++) {
      const side = i + j / 16;
      const avstand = stripeAvstand(i, side);
      assert.equal(stripeSkift(0, avstand, E), stripeSkift(i, side, E));
      assert.equal(aktivBredde(1 - Math.abs(avstand), W, E), aktivBredde(1 - Math.abs(i - side), W, E));
    }
  }
});

test('iPad laster først synlige miniatyrer på begge sider med og uten Info', () => {
  for (const bredde of [404, 830, 1210]) for (const i of [0, 3, 8000, 16980]) {
    const start = stripeStart(i, bredde, 23, 16981);
    assert.equal(start.offset, i * 23);
    assert.ok(start.start <= Math.max(0, i - Math.ceil(bredde / 46)));
    assert.ok(start.start + start.antall > Math.min(16980, i + Math.ceil(bredde / 46)));
    assert.ok(start.antall <= Math.ceil(bredde / 23) + 4);
  }
});
