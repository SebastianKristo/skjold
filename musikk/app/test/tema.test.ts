import test from 'node:test';
import assert from 'node:assert/strict';
import { colors } from '../src/theme.ts';

function lys(hex: string) {
  const x = parseInt(hex.slice(1, 3), 16) / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

test('nøytrale grunnflater med lesbar tekst på alle nivåer', () => {
  const flater = [colors.bg, colors.surface, colors.surface2, colors.surface3];
  const tekst = [colors.text, colors.textDim, colors.textFaint];
  for (const farge of [...flater, ...tekst]) {
    assert.equal(farge, '#' + farge.slice(1, 3).repeat(3));
  }
  for (const bg of flater) for (const fg of tekst) {
    assert.ok((lys(fg) + 0.05) / (lys(bg) + 0.05) >= 4.5, fg + ' på ' + bg);
  }
});
