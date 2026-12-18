import test from 'node:test'
import assert from 'node:assert/strict'
import { read, save } from '../device.web.ts'
import { initial } from '../plan.ts'
test('Lagring og ny åpning bevarer også en tom oppgaveliste', () => {
  const cache = new Map()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { setItem: (k, v) => cache.set(k, v), getItem: (k) => cache.get(k) },
  })
  try {
    const d = initial('2026-12-18')
    assert.equal(read(), undefined)
    save(d)
    assert.deepEqual(read(), d)
    save({ ...d, tasks: [] })
    assert.deepEqual(read().tasks, [])
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  }
})
