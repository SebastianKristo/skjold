import test from 'node:test'
import assert from 'node:assert/strict'
import { SVEIP, klarTilSletting, plass, slipp } from '../sveip.ts'
test('kort sveip viser Slett i begge retninger, og 62 % sletter', () => {
  assert.deepEqual(slipp(39, 350, false), { slett: false, hvile: 0 })
  assert.deepEqual(slipp(40, 350, false), { slett: false, hvile: 76 })
  assert.deepEqual(slipp(-120, 350, false), { slett: false, hvile: -76 })
  assert.equal(slipp(216, 350, false).slett, false)
  assert.equal(slipp(217, 350, false).slett, true)
  assert.equal(slipp(-217, 350, false).slett, true)
})
test('avbrudd og rad uten målt bredde sletter aldri', () => {
  assert.deepEqual(slipp(350, 350, true), { slett: false, hvile: 0 })
  assert.equal(slipp(350, 0, false).slett, false)
})
test('raden stopper ved sin egen bredde, og fortsetter fra åpen stilling', () => {
  assert.equal(plass(0, 999, 350), 350)
  assert.equal(plass(0, -999, 350), -350)
  assert.equal(plass(-76, -20, 350), -96)
  assert.equal(klarTilSletting(-217, 350), true)
  assert.deepEqual([SVEIP.ut, SVEIP.flytt, SVEIP.vent, SVEIP.angre], [170, 255, 110, 5000])
})
