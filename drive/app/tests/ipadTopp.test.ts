import { expect, it } from 'vitest';
import { ipadTopp } from '../src/ipadTopp';

it.each([700, 744, 768, 820, 1024, 1194])('holder fanene i øverste rad ved bredde %i', width => {
  expect(ipadTopp(width).hoyde).toBe(80);
  expect(ipadTopp(width, true).hoyde).toBe(80);
  expect(ipadTopp(width).visVerktoy).toBe(true);
});

it('gir plass til Ferdig og Velg alle i stående visning', () => {
  expect(ipadTopp(820, true).visVerktoy).toBe(false);
  expect(ipadTopp(1024, true).visVerktoy).toBe(true);
});
