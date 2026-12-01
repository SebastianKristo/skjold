// Tekstene i infopanelet på brede skjermer (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eksponering, filLinje, lukkerTekst, megapiksler, opplastetFra, tidssone } from '../src/components/visning/infoTekst.ts';

test('lukker og eksponering', () => {
  assert.equal(lukkerTekst('0.004'), '1/250 s');
  assert.equal(lukkerTekst('1/125'), '1/125 s');
  assert.equal(lukkerTekst('2'), '2 s');
  assert.equal(lukkerTekst(null), null);
  assert.equal(eksponering({ aperture: 1.8, shutter: '1/250', focalLength: 26.2, iso: 100 }), 'ƒ/1,8  ·  1/250 s  ·  26 mm  ·  ISO 100');
  assert.equal(eksponering({}), '');
});

test('megapiksler, oppløsning og HDR', () => {
  assert.equal(megapiksler(4032, 3024), '12 MP');
  assert.equal(megapiksler(1000, 800), '0,8 MP');
  assert.equal(megapiksler(null, 3000), null);
  assert.equal(filLinje(4032, 3024, true), '4032 × 3024  ·  12 MP  ·  HDR');
  assert.equal(filLinje(null, null), null);
});

test('tidssone med forskyvning', () => {
  assert.equal(tidssone('2026-07-01T12:00:00Z', 'Europe/Oslo'), 'GMT+02:00  ·  Europe/Oslo');
  assert.equal(tidssone('2026-01-01T12:00:00Z', 'Europe/Oslo'), 'GMT+01:00  ·  Europe/Oslo');
  assert.equal(tidssone('2026-01-01T12:00:00Z', 'UTC'), 'GMT+00:00  ·  UTC');
  assert.equal(tidssone('2026-01-01T12:00:00Z', 'Ikke/En_Sone'), 'Ikke/En_Sone');
  assert.equal(tidssone('2026-01-01T12:00:00Z', null), null);
});

test('hvor bildet kom fra', () => {
  assert.equal(opplastetFra('upload', 'ios-abc123'), 'Lastet opp fra iPhone eller iPad');
  assert.equal(opplastetFra('upload', 'skjold-bilder-web'), 'Lastet opp fra nettleseren');
  assert.equal(opplastetFra('upload', 'android-x'), 'Lastet opp fra Android');
  assert.equal(opplastetFra('upload', null), 'Lastet opp');
  assert.equal(opplastetFra('library', null), 'Fra en mappe på serveren');
  assert.equal(opplastetFra('immich', 'ios-1'), 'Hentet fra Immich');
});
