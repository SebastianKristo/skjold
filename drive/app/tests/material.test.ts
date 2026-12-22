import { describe, expect, it } from 'vitest';
import { androidOppsett, navigasjonsmål } from '../src/core/material';

describe('Flytende navigasjon i Drive', () => {
  it('har plass til alle faner og Ny uten overlapp', () => {
    for (const bredde of [280, 320, 344, 360, 390, 412, 480, 599]) {
      for (const skrift of [1, 1.3, 2]) {
        for (const ny of [false, true]) {
          const m = navigasjonsmål(bredde, skrift, ny);
          expect(m.steg).toBeGreaterThanOrEqual(48);
          expect(m.ekstra).toBeGreaterThanOrEqual(24);
          expect(4 * m.steg + m.ekstra + 12).toBeCloseTo(m.linje);
          expect(m.linje + 2 * m.kant + (m.vedSiden ? 68 : 0)).toBeLessThanOrEqual(bredde);
          expect(m.plass).toBeGreaterThanOrEqual(m.høyde + 10 + (ny && !m.vedSiden ? 72 : 0));
        }
      }
    }
  });

  it('flytter Ny over linjen ved stor tekst og på smale telefoner', () => {
    expect(navigasjonsmål(360, 1, true).vedSiden).toBe(true);
    expect(navigasjonsmål(360, 1.5, true).vedSiden).toBe(false);
    expect(navigasjonsmål(320, 1, true).vedSiden).toBe(false);
    expect(navigasjonsmål(412, 1, false).vedSiden).toBe(false);
  });
});

describe('Åpen Fold', () => {
  it('veksler mellom ytterskjerm, åpen skjerm og stor sidestolpe', () => {
    expect(androidOppsett(360, 850)).toBe('telefon');
    expect(androidOppsett(599, 800)).toBe('telefon');
    expect(androidOppsett(600, 480)).toBe('fold');
    expect(androidOppsett(750, 825)).toBe('fold');
    expect(androidOppsett(825, 750)).toBe('fold');
    expect(androidOppsett(850, 390)).toBe('telefon');
    expect(androidOppsett(1020, 800)).toBe('nettbrett');
  });
});
