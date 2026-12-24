import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOKKEL, skjoldAdresse } from '../src/skjoldDomene.ts';

test('Det delte lageret bruker nøkkelen Skjold-appene alt har', () => assert.equal(NOKKEL, 'skjold.installasjon.v1'));

test('Domenet lagres slik brukeren skrev det', () => {
  assert.equal(skjoldAdresse('eksempel.no'), 'eksempel.no');
  assert.equal(skjoldAdresse(' https://Sky.Eksempel.no/ '), 'sky.eksempel.no');
  assert.equal(skjoldAdresse('hjem.eksempel.no'), 'hjem.eksempel.no');
});

test('Bare domener godtas, så alle Skjold-appene kan lese verdien', () => {
  for (const d of ['', 'eksempel', 'http://eksempel.no', 'eksempel.no/sti', 'eksempel.no:8443', '192.168.1.20', 'eks empel.no', 'a..no', 'bruker@eksempel.no'])
    assert.equal(skjoldAdresse(d), null, d);
  assert.equal(skjoldAdresse('a'.repeat(60) + '.' + 'b'.repeat(60) + '.' + 'c'.repeat(60) + '.' + 'd'.repeat(60) + '.eksempel.no'), null);
});
