import assert from 'node:assert/strict'
import test from 'node:test'
import { RING_FARGER, harRing, ringBuer, ringMaal } from '../ring.ts'

test('Skjold-ringen har fem buer med mellomrom og første bue øverst', () => {
  const buer = ringBuer(48)
  assert.deepEqual(buer.map((b) => b.farge), ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'])
  assert.equal(RING_FARGER.length, 5)
  const omkrets = buer[0].strek[0] + buer[0].strek[1]
  assert.ok(Math.abs(buer[0].strek[0] / omkrets - 65 / 360) < 1e-9)
  assert.equal(buer[0].roter, -122.5)
  assert.equal(buer[1].roter - buer[0].roter, 72)
})

test('bildet får plass innenfor ringen', () => {
  assert.deepEqual(ringMaal(48), { tykk: 3, luft: 2, inni: 38 })
  assert.deepEqual(ringMaal(108), { tykk: 6, luft: 4, inni: 88 })
  assert.equal(ringMaal(20).tykk, 2)
})

test('ringen vises bare for en Skjold-økt', () => {
  assert.equal(harRing({ name: 'Test Person' }, { origin: 'https://huske.eksempel.no', token: 't' }), true)
  assert.equal(harRing(null, { origin: 'https://huske.eksempel.no', token: 't' }), false)
  assert.equal(harRing(null, null), false)
})
