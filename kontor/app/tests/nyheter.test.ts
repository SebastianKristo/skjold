import { describe, expect, it } from 'vitest';
import { NYHETSTEGNINGER } from '../../../drive/app/src/core/nyhetstegninger';
import { NYHETER } from '../src/nyheter';

// Logikken er testet i Drive-appen (drive/app/tests/nyheter.test.ts). Her: lista i Kontor-appen.
describe('«Hva er nytt» i Kontor-appen', () => {
  it('unike id-er, tekst, og tegningene finnes', () => {
    expect(new Set(NYHETER.map((n) => n.id)).size).toBe(NYHETER.length);
    for (const n of NYHETER) {
      expect(n.tittel.length, n.id).toBeGreaterThan(0);
      expect(n.tekst.length, n.id).toBeGreaterThan(0);
      if (n.illustrasjon) expect(NYHETSTEGNINGER[n.illustrasjon], n.id).toMatch(/^<svg /);
    }
  });
});
