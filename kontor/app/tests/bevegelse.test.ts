import { describe, expect, it } from 'vitest';
import { forsinkelse, gummibånd, LISTE, skalLukke, trykkSkala, ut, VARIGHET } from '../src/logikk/bevegelse';

describe('bevegelse', () => {
  it('ut er ca. 70 % av inn', () => {
    expect(ut(VARIGHET.lang)).toBe(238);
    expect(ut(VARIGHET.middels)).toBe(154);
  });
  it('trykk krymper 0,97, store rader 0,985, hele flater ingenting', () => {
    expect(trykkSkala(44, 44)).toBe(0.97);
    expect(trykkSkala(360, 62)).toBe(0.985);
    expect(trykkSkala(400, 800)).toBe(1);
  });
  it('lister forsinkes høyst åtte steg', () => {
    expect(forsinkelse(0)).toBe(0);
    expect(forsinkelse(3)).toBe(3 * LISTE.forsinkelse);
    expect(forsinkelse(40)).toBe(LISTE.maks * LISTE.forsinkelse);
  });
  it('gummibåndet gir motstand og beholder retningen', () => {
    expect(Math.abs(gummibånd(-200))).toBeLessThan(200 * 0.55);
    expect(gummibånd(-50)).toBeLessThan(0);
    expect(gummibånd(400, 60)).toBeLessThan(60);
  });
  it('arket lukkes på avstand eller fart', () => {
    expect(skalLukke(30, 0.1, 400)).toBe(false);
    expect(skalLukke(120, 0, 400)).toBe(true);
    expect(skalLukke(30, 1.2, 400)).toBe(true);
    expect(skalLukke(5, 2, 400)).toBe(false);
  });
});
