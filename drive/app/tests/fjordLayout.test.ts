import { expect, test } from 'vitest';
import { fjordLayout } from '../src/oppsett/fjordLayout';

test('Åpen Fold og liggende iPad lar midten være fri', () => {
  for (const [w,h] of [[690,710],[832,750],[750,832],[1024,768],[1210,834],[1366,1024]]) {
    const m = fjordLayout(w,h);
    expect(m.delt).toBe(true);
    expect(m.kolonne).toBeGreaterThanOrEqual(275);
    expect(m.kolonne + m.kant).toBeLessThanOrEqual(w / 2 - 20);
  }
});
test('Stående iPad, telefon, smalt vindu og stor skrift får én kolonne', () => {
  expect(fjordLayout(834,1194)).toMatchObject({ brett: true, delt: false });
  expect(fjordLayout(402,874).delt).toBe(false);
  expect(fjordLayout(580,680).delt).toBe(false);
  expect(fjordLayout(780,770,1.6).delt).toBe(false);
});
