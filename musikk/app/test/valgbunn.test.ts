import test from 'node:test';
import assert from 'node:assert/strict';
import { valgBunn } from '../src/valgbunn.ts';

test('valglinja står rett over fanelinja når ingenting er i spilleren', () => {
  assert.equal(valgBunn({ innerst: 83, vindu: 34, harSpor: false, pad: false }), 91);
});

test('valglinja står over minispilleren, enten iOS har regnet den med eller ikke', () => {
  assert.equal(valgBunn({ innerst: 83, vindu: 34, harSpor: true, pad: false }), 151);
  assert.equal(valgBunn({ innerst: 143, vindu: 34, harSpor: true, pad: false }), 151);
});

test('ipad: over kapselen når noe er i spilleren, ellers nær kanten', () => {
  assert.equal(valgBunn({ innerst: 20, vindu: 20, harSpor: false, pad: true }), 28);
  assert.equal(valgBunn({ innerst: 20, vindu: 20, harSpor: true, pad: true }), 98);
});
