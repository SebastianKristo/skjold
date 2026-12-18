import test from 'node:test'
import assert from 'node:assert/strict'
import { markHabit, streak } from '../plan.ts'
import { redirectSystemPath } from '../app/+native-intent.ts'
const today = '2027-01-01'
const h = { title: 'Les', id: '1', start: '2026-12-29', dates: ['2026-12-30', '2026-12-31'] }
test('Dagens vane kan angres uten å bryte rekken fra i går', () => {
  const next = markHabit(h, today, today)
  assert.equal(streak(next, today), 3)
  assert.deepEqual(markHabit(next, today, today), h)
  assert.equal(streak(h, today), 2)
  assert.equal(streak(h, '2027-01-02'), 0)
})
test('Historikk kan rettes innenfor gyldige dager', () => {
  for (const d of ['2026-12-28', '2027-01-02', '2026-12-32']) assert.equal(markHabit(h, d, today), h)
  assert.equal(streak(markHabit(h, '2026-12-30', today), today), 1)
  assert.equal(streak(markHabit(h, h.start, today), today), 3)
})
test('Retur fra innlogging åpner Kalender uten parametre i ruten', () => {
  for (const path of ['huske://auth?code=example', '/auth?state=test', 'huske:///auth#error'])
    assert.equal(redirectSystemPath({ path }), '/kalender')
  assert.equal(redirectSystemPath({ path: '/vaner' }), '/vaner')
})
