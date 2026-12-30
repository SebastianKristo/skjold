import test from 'node:test';
import assert from 'node:assert/strict';
import { colors, lyseFarger } from '../src/theme.ts';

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

function luminans(hex: string) {
  const kanaler = [1, 3, 5].map(i => lys('#' + hex.slice(i, i + 2)));
  return kanaler[0] * 0.2126 + kanaler[1] * 0.7152 + kanaler[2] * 0.0722;
}

test('lys modus har lesbar tekst på alle grunnflater og knapper', () => {
  const f = lyseFarger;
  assert.equal(f.lys, true);
  assert.ok(luminans(f.bg) > 0.9);
  for (const bak of [f.bgDeep, f.bg, f.surface, f.surface2, f.surface3]) {
    for (const tekst of [f.text, f.textDim, f.textFaint, f.accent, f.gold, f.teal, f.danger, f.ok]) {
      const kontrast = (luminans(bak) + 0.05) / (luminans(tekst) + 0.05);
      assert.ok(kontrast >= 4.5, tekst + ' på ' + bak + ': ' + kontrast);
    }
  }
});

test('mørk modus beholder grunnfarger og lys tekst', () => {
  assert.equal(colors.lys, false);
  assert.deepEqual([colors.bg, colors.bgDeep, colors.surface, colors.surface2, colors.surface3,
    colors.text, colors.textDim, colors.textFaint, colors.accent],
    ['#111111', '#0B0B0C', '#1B1B1B', '#262626', '#343434', '#FAFAFA', '#BDBDBD', '#A4A4A4', '#FF6B5A']);
});
