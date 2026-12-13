import { describe, expect, it } from 'vitest';
import { spreArtister } from '../src/spreArtister.js';

describe('spreArtister', () => {
  const k = (x: { a: string }) => x.a;
  it('flytter fram en annen artist når samme artist kommer to ganger på rad', () => {
    const ut = spreArtister([{ a: 'A' }, { a: 'A' }, { a: 'B' }, { a: 'C' }], k).map(k);
    expect(ut).toEqual(['A', 'B', 'A', 'C']);
  });
  it('beholder rekkefølgen når den allerede er spredd', () => {
    expect(spreArtister([{ a: 'A' }, { a: 'B' }, { a: 'A' }], k).map(k)).toEqual(['A', 'B', 'A']);
  });
  it('gjør ingenting når bare én artist er igjen', () => {
    expect(spreArtister([{ a: 'A' }, { a: 'B' }, { a: 'B' }, { a: 'B' }], k).map(k)).toEqual(['A', 'B', 'B', 'B']);
  });
  it('mister ingen sanger', () => {
    const inn = ['A', 'A', 'A', 'B', 'B', 'C'].map((a, i) => ({ a, i }));
    const ut = spreArtister(inn, k);
    expect(ut.map((x) => x.i).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    for (let i = 1; i < ut.length; i++) expect(ut[i].a).not.toBe(ut[i - 1].a);
  });
});
