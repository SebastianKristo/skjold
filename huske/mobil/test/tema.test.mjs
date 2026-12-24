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
    for (const flate of [t.bg, t.panel]) {
      assert.ok(kontrast(t.ink, flate) >= 7, 'tekst på ' + flate)
      assert.ok(kontrast(t.dim, flate) >= 4.5, 'dempet tekst på ' + flate)
      assert.ok(kontrast(t.tone, flate) >= 4.5, 'signaltekst på ' + flate)
    }
    assert.ok(kontrast(t.onAcc, t.acc) >= 7)
    // Blekket på listefargene i plan.ts.
    for (const liste of ['#B6A1FC', '#91D9B6', '#F2A283', '#86BFFC', '#F0C46A', '#EE95C0']) assert.ok(kontrast(t.onAcc, liste) >= 7, liste)
  }
})
