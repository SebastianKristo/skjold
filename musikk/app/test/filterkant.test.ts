import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterkant } from '../src/filterkant.ts';

test('skjuler pilen før måling og når alle filtrene får plass', () => {
  assert.equal(filterkant(0, 650, 0), null);
  assert.equal(filterkant(768, 650, 0), null);
  assert.equal(filterkant(390, 390.5, 0), null);
});

test('viser flere filtre i etapper og stopper ved siste valg', () => {
  assert.equal(filterkant(320, 650, 0), 232);
  assert.equal(filterkant(320, 650, 232), 330);
  assert.equal(filterkant(320, 650, 330), null);
});

test('tåler sprett ved begge kanter og ny vindusbredde', () => {
  assert.equal(filterkant(390, 650, -25), 260);
  assert.equal(filterkant(390, 650, 280), null);
  assert.equal(filterkant(800, 650, 260), null);
});
