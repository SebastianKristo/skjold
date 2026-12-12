// Tester for grensen på feil passord og koder (grense.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lagGrense, klientIp } from '../grense.js';

test('ti feil per nøkkel gir sperre, og den går ut etter vinduet', () => {
  let t = 0;
  const g = lagGrense({ maks: 10, totalMaks: 1000, vinduMs: 1000, nå: () => t });
  for (let i = 0; i < 9; i++) g.feil(['ip:a', 'e:kari@eksempel.no']);
  assert.equal(g.sperret(['ip:a']), false);
  g.feil(['ip:a', 'e:kari@eksempel.no']);
  assert.equal(g.sperret(['ip:b', 'e:kari@eksempel.no']), true, 'samme e-post fra en ny adresse er også sperret');
  assert.equal(g.sperret(['ip:b', 'e:ola@eksempel.no']), false);
  t = 1001;
  assert.equal(g.sperret(['ip:a', 'e:kari@eksempel.no']), false);
});

test('en ny adresse per forsøk hjelper ikke: den samlede grensen slår til', () => {
  const g = lagGrense({ maks: 10, totalMaks: 50 });
  for (let i = 0; i < 50; i++) g.feil(['ip:' + i, 'e:x' + i]);
  assert.equal(g.sperret(['ip:ny', 'e:ny']), true);
});

test('riktig passord nullstiller nøklene', () => {
  const g = lagGrense({ maks: 3, totalMaks: 1000 });
  g.feil(['e:kari']); g.feil(['e:kari']); g.ok(['e:kari']); g.feil(['e:kari']); g.feil(['e:kari']);
  assert.equal(g.sperret(['e:kari']), false);
});

test('klientadressen: tunnelen, så proxyen, så tilkoblingen', () => {
  assert.equal(klientIp({ headers: { 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '10.0.0.1' } }), '203.0.113.5');
  assert.equal(klientIp({ headers: { 'x-forwarded-for': '198.51.100.2, 10.0.0.1' } }), '198.51.100.2');
  assert.equal(klientIp({ headers: {}, socket: { remoteAddress: '192.168.1.20' } }), '192.168.1.20');
  assert.equal(klientIp({ headers: {} }), '');
});
