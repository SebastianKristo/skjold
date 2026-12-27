import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from './gammelt.mjs'
import { switchPlan, exchangeHuske } from '../huskeSync.ts'
import { scope } from '../reconcile.ts'

test('Ingen eksempler eller private oppgaver følger med til en annen konto', async () => {
  const d = initial('2026-12-19')
  d.tasks.push({ ...d.tasks[0], id: 'privat', example: false })
  const a = switchPlan(d, 'a')
  assert.deepEqual(
    a.tasks.map((t) => t.id),
    ['privat']
  )
  const local = switchPlan(a)
  assert.equal(local.tasks.length, 0)
  const b = switchPlan(local, 'b')
  assert.equal(b.tasks.length, 0)
  assert.deepEqual(switchPlan(switchPlan(b), 'a').tasks, a.tasks)
  assert.equal(
    await exchangeHuske(
      { origin: 'https://test.example', account: 'b', token: '' },
      () => a,
      assert.fail
    ),
    undefined
  )
})
test('En navnelik delt liste mottar ikke en privat oppgave', async (t) => {
  const c = { origin: 'https://test.example', account: 'a', token: 'test' }
  const d = initial('2026-12-19')
  d.tasks[0].example = false
  let data = switchPlan(d, scope(c))
  const mine = { id: 'mine', mine: true, private: true, kind: 'mine', name: 'Mine', color: '#abcdef' }
  const shared = { ...mine, id: 'delt', name: 'Jobb', private: false, kind: null }
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const payload = opts.body && JSON.parse(opts.body)
    urls.push(url)
    if (url.endsWith('/api/huske'))
      return Response.json({ me: { id: 'a' }, lists: [mine, shared], items: [] })
    if (url.endsWith('archived=1')) return Response.json({ items: [] })
    if (url.endsWith('/lists'))
      return Response.json({ list: { ...mine, kind: null, id: 'privat', name: payload.name } })
    assert.equal(payload.list, 'privat')
    return Response.json({ item: { ...payload, id: 1, updatedAt: 1 } })
  })
  await exchangeHuske(
    c,
    () => data,
    (next) => (data = next)
  )
  assert.equal(urls.length, 4)
  assert.equal(data.tasks.length, 1)
})
test('Nye oppgaver fra lokal bruk følger med ved ny innlogging', () => {
  const d = initial('2026-12-19')
  const a = switchPlan(d, 'a')
  const local = switchPlan(a)
  local.tasks.push({ ...d.tasks[1], id: 'ny', example: false })
  const restored = switchPlan(local, 'a')
  assert.equal(restored.tasks.length, 1)
  assert.ok(restored.lists.some((l) => l.id === restored.tasks[0].list))
})
