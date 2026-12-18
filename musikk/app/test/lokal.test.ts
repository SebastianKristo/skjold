import test from 'node:test';
import assert from 'node:assert/strict';
import { lokalEnhetsside } from '../src/skjold/lokal.ts';

test('enhetsliste, oppsett og styring kan brukes lokalt med LAN-støtte', () => {
  for (const side of ['skjold', 'skjold-ny', 'skjold-enhet']) {
    const sti = ['(main)', '(skjold)', side];
    assert.equal(lokalEnhetsside(sti, true), true);
    assert.equal(lokalEnhetsside(sti, false), false);
  }
});

test('lokal styring åpner ingen musikksider, modaler eller ukjente undersider', () => {
  for (const sti of [[], ['player'], ['skjold-login'], ['(main)', '(library)', 'library'],
    ['(main)', '(home)', 'skjold'], ['(main)', '(skjold)', 'settings'],
    ['(main)', '(skjold)', 'skjold', 'admin'], ['annet', '(skjold)', 'skjold']]) {
    assert.equal(lokalEnhetsside(sti, true), false, sti.join('/'));
  }
});
