import test from 'node:test'
import assert from 'node:assert/strict'
import { neste, standardValg, tolkValg } from '../plan.ts'

const t = { id: 'a', title: 'Vann plantene', note: '', day: '2027-01-31', time: '09:00', list: '1', done: true, flag: false, alert: true }

test('neste forekomst følger gjentakelsen og er åpen', () => {
  assert.equal(neste({ ...t, repeat: 'dag' }, 'b').day, '2027-02-01')
  assert.equal(neste({ ...t, repeat: 'uke' }, 'b').day, '2027-02-07')
  assert.equal(neste({ ...t, repeat: 'maned' }, 'b').day, '2027-02-28')
  assert.equal(neste({ ...t, repeat: 'ar', day: '2028-02-29' }, 'b').day, '2029-02-28')
  const n = neste({ ...t, repeat: 'uke', steps: [{ id: 's', title: 'Basilikum', done: true }], link: { owner: 'x', key: 'y' } }, 'b')
  assert.deepEqual([n.id, n.done, n.time, n.repeat, n.link], ['b', false, '09:00', 'uke', undefined])
  assert.deepEqual(n.steps, [{ id: 's', title: 'Basilikum', done: false }])
})

test('uten gjentakelse eller dato finnes ingen neste', () => {
  assert.equal(neste(t, 'b'), null)
  assert.equal(neste({ ...t, repeat: 'dag', day: '' }, 'b'), null)
  assert.equal(neste({ ...t, repeat: 'dag', day: 'tull' }, 'b'), null)
})

test('innstillingene tåler ukjent innhold', () => {
  assert.deepEqual(tolkValg(null), standardValg)
  assert.deepEqual(tolkValg({ utseende: 'rosa', sortering: 5, fullforte: false, haptikk: 'ja', liste: 7 }),
    { utseende: 'system', liste: '', fullforte: false, sortering: 'tid', haptikk: true })
  assert.deepEqual(tolkValg({ utseende: 'mork', sortering: 'liste', liste: 'abc', haptikk: false, fullforte: true }),
    { utseende: 'mork', liste: 'abc', fullforte: true, sortering: 'liste', haptikk: false })
})
