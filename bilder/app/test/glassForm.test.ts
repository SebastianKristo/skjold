// Tester for formen på Liquid Glass (hjørneradius). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fasteMal, glassRadius } from '../src/glassForm.ts';

test('kapsel: halve høyden, ikke 999', () => {
  assert.equal(glassRadius(999, undefined, 46), 23);
  assert.equal(glassRadius(999, 200, 36), 18);
});

test('rund knapp: halve den korteste siden', () => {
  assert.equal(glassRadius(999, 42, 42), 21);
  assert.equal(glassRadius(999, 30, 46), 15);
});

test('kapsel uten kjent høyde må måles først', () => {
  assert.equal(glassRadius(999), undefined);
  assert.equal(glassRadius(999, 120), undefined);
});

test('liten radius brukes som den er, men aldri mer enn halve høyden', () => {
  assert.equal(glassRadius(22), 22);
  assert.equal(glassRadius(26, 286, 400), 26);
  assert.equal(glassRadius(30, 100, 40), 20);
});

test('faste mål leses bare fra tall', () => {
  assert.deepEqual(fasteMal({ width: 42, height: 42 }), { bredde: 42, hoyde: 42 });
  assert.deepEqual(fasteMal({ width: '100%', height: 36 }), { bredde: undefined, hoyde: 36 });
  assert.deepEqual(fasteMal(undefined), { bredde: undefined, hoyde: undefined });
});
