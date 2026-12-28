import test from 'node:test';
import assert from 'node:assert/strict';
import { matches } from '../src/kino/search.ts';
const f = {
  title: 'Nordlys',
  genre: 'Action',
  min: 113,
  ep: '',
  played: false,
  year: 1994,
  badges: ['4K', 'Atmos'],
  sub: true,
};
test('Kinovisningen kombinerer sjanger, tiår, spilletid og lyd', () => {
  for (const q of [
    'Actionfilmer fra 90-tallet',
    'Filmer under 120 minutter',
    '4K-filmer med Dolby Atmos',
    'Filmer jeg ikke har sett med norsk tekst',
  ])
    assert.ok(matches(f, q), q);
  assert.equal(matches(f, 'Filmer under 90 minutter'), false);
  assert.equal(matches({ ...f, ep: 'S1 E2' }, 'Filmer'), false);
});
test('Ukjente tekstspor teller ikke som manglende', () => {
  assert.equal(matches({ ...f, sub: undefined }, 'Mangler norsk tekst'), false);
  assert.equal(matches({ ...f, sub: false }, 'Mangler norsk tekst'), true);
});
