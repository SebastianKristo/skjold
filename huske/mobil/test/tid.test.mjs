import test from 'node:test'
import assert from 'node:assert/strict'
import { dagTekst, dato, kortDato, maanedsdager, mandag, nesteDag, ukedagNavn } from '../ui/tid.ts'
test('datoer på skjermen', () => {
  const i = '2026-12-26'
  assert.deepEqual(['2026-12-26', '2026-12-27', '2026-12-25', '2026-12-28', '2027-01-02', '2026-12-20'].map((d) => dagTekst(d, i)), ['I dag', 'I morgen', 'I går', 'Mandag', '2. januar 2027', '20. desember'])
  assert.equal(ukedagNavn(i), 'Lørdag')
  assert.equal(ukedagNavn('2026-12-27'), 'Søndag')
  assert.equal(mandag(i), '2026-12-21')
  assert.equal(nesteDag(i, 'Lørdag'), '2027-01-02')
  assert.equal(nesteDag(i, 'Mandag'), '2026-12-28')
  assert.equal(kortDato('2026-05-04'), '4. mai')
  assert.equal(dato('2027-01-02'), '2. januar')
  const m = maanedsdager('2026-12-10')
  assert.equal(m[0], '2026-11-30')
  assert.equal(m.length, 42)
})
