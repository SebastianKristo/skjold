import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const swift = readFileSync(new URL('../ios/SkjoldWidget/SkjoldWidget.swift', import.meta.url), 'utf8');

test('widgetene bruker lys bakgrunn bare i lys modus på Hjem-skjermen', () => {
  assert.match(swift, /familie == \.accessoryCircular \|\| familie == \.accessoryRectangular/);
  assert.ok(swift.includes('WidgetFarger(lys: !låst && modus == .light)'));
  assert.ok(swift.includes('lys ? .primary : .white'));
  assert.ok(swift.includes('lys ? Color(red: 0.99, green: 0.99, blue: 1) : Color(red: 0.08, green: 0.07, blue: 0.11)'));
  assert.doesNotMatch(swift, /foregroundStyle\(\.white\)\.widgetBackground/);
});

test('tekst i lys modus har minst 4,5 i kontrast selv med svart omslag', () => {
  const luminans = (rgb: number[]) => rgb.reduce((sum, c, i) =>
    sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), 0);
  const dekning = Number(swift.match(/opacity\(farger.lys \? ([\d.]+)/)?.[1]);
  const bakgrunn = luminans([0.99, 0.99, 1].map(c => c * (1 - dekning)));
  const grå = Number(swift.match(/sekundær: .*?Color\(white: ([\d.]+)/)?.[1]);
  const farger = [...swift.matchAll(/var (?:status|episode): Color .*?lys \? Color\(red: ([\d.]+), green: ([\d.]+), blue: ([\d.]+)/g)];
  assert.equal(farger.length, 2);
  for (const rgb of [[grå, grå, grå], ...farger.map(m => m.slice(1).map(Number))]) {
    const kontrast = (bakgrunn + 0.05) / (luminans(rgb) + 0.05);
    assert.ok(kontrast >= 4.5, 'Kontrast: ' + kontrast);
  }
});
