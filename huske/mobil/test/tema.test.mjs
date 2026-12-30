import test from 'node:test'
import assert from 'node:assert/strict'
import { dag, kveld, temaFor } from '../tema.ts'
const lys = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const kontrast = (a, b) => (Math.max(lys(a), lys(b)) + 0.05) / (Math.min(lys(a), lys(b)) + 0.05)
test('appen følger systemets tema, og mørkt er reserve', () => {
  assert.equal(temaFor('light'), dag)
  assert.equal(temaFor('dark'), kveld)
  assert.equal(temaFor(null), kveld)
})
test('tekst er lesbar i begge temaer', () => {
  for (const t of [dag, kveld]) {
    for (const flate of [t.bg, t.kort, t.felt]) assert.ok(kontrast(t.ink, flate) >= 7, 'tekst på ' + flate)
    for (const flate of [t.bg, t.kort, t.felt]) for (const f of ['dim', 'tone', 'fare']) assert.ok(kontrast(t[f], flate) >= 4.5, f + ' på ' + flate + ' ' + kontrast(t[f], flate))
    for (const [a, b] of [[t.paaAcc, t.acc], [t.paaSterk, t.sterk]]) assert.ok(kontrast(a, b) >= 7)
    for (const [a, b] of [['#FFFFFF', t.hode], [t.hodeDim, t.hode], ['#FFFFFF', t.fareFlate], ['#FFFFFF', '#CB3039'], [t.tone, t.merket], [t.ink, t.merket]]) assert.ok(kontrast(a, b) >= 4.5, a + ' på ' + b)
    assert.ok(kontrast('#FFFFFF', t.hak) >= 3)
  }
})
