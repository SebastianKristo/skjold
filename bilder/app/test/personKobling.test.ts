// Tester for «Koble til Skjold-bruker» på en person (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delForklaring, delTekst, filterKandidater, fornavn, kandidatMerke, kanVelges, kontoNavn } from '../src/personKobling.ts';
import type { Kandidat, Person } from '../src/types.ts';

const k = (p: Partial<Kandidat>): Kandidat => ({ name: '', email: '', hasUser: false, source: 'cloud', isMe: false, ...p });
const liste: Kandidat[] = [
  k({ sub: 'per', name: 'Per', email: 'per@eksempel.no' }),
  k({ sub: 'kari', name: 'Kari Nordmann', email: 'kari@eksempel.no', hasUser: true, userId: 'u-kari' }),
  k({ sub: 'meg', name: 'Admin', email: 'admin@eksempel.no', hasUser: true, isMe: true }),
  k({ userId: 'u-ola', name: 'Ola', email: 'ola@eksempel.no', hasUser: true, source: 'server', person: { id: 'p2', name: 'Onkel Ola' } }),
];

test('kandidater: deg først, så de med bruker, og søk i navn og e-post', () => {
  assert.deepEqual(filterKandidater(liste, '').map((x) => x.name), ['Admin', 'Kari Nordmann', 'Ola', 'Per']);
  assert.deepEqual(filterKandidater(liste, 'NORD').map((x) => x.name), ['Kari Nordmann']);
  assert.deepEqual(filterKandidater(liste, 'per@').map((x) => x.name), ['Per']);
  assert.deepEqual(filterKandidater(liste, 'finnes ikke'), []);
});

test('kandidater: merket og om de kan velges', () => {
  assert.equal(kandidatMerke(liste[3], 'p1'), 'Koblet til Onkel Ola');
  assert.equal(kanVelges(liste[3], 'p1'), false);
  assert.equal(kanVelges(liste[3], 'p2'), true);
  assert.equal(kandidatMerke(liste[3], 'p2'), 'Koblet hit');
  assert.equal(kandidatMerke(liste[2], 'p1'), 'Deg');
  assert.equal(kandidatMerke(liste[1], 'p1'), 'Har bruker her');
  assert.equal(kandidatMerke(liste[0], 'p1'), null);
});

test('tekstene for deling', () => {
  assert.equal(kontoNavn({ name: '', email: 'x@eksempel.no' }), 'x@eksempel.no');
  assert.equal(fornavn('Kari Nordmann'), 'Kari');
  const p: Person = { id: 'p1', name: 'Mormor', count: 3, skjold: { sub: 'kari', name: 'Kari Nordmann', userId: 'u-kari' } };
  assert.equal(delTekst(p), 'Del bildene med Kari');
  assert.match(delForklaring(p), /^Av\. .*«Bilder av deg»/);
  assert.match(delForklaring({ ...p, sharePhotos: true }), /^Kari ser bildene/);
  assert.match(delForklaring({ ...p, skjold: { sub: 'per', name: 'Per' } }), /ingen bruker/);
  assert.match(delForklaring({ ...p, isMe: true }), /Dette er deg/);
});
