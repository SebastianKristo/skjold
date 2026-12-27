import test from 'node:test'
import assert from 'node:assert/strict'
import { alarms, valid, monthGrid, shift, monday, postpone, when } from '../plan.ts'
import { initial } from './gammelt.mjs'
const start = '2026-12-31'
const demo = initial(start)
const t = { ...demo.tasks[1], alert: true }
test('Eksempeloppgavene lager ingen varsler', () => {
  assert.deepEqual(alarms(demo.tasks, 0), [])
  assert.equal(demo.tasks.filter((x) => x.day === start).length, 5)
})
test('Datovelgeren starter på mandag og tåler årsskifte', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28')
  assert.equal(monthGrid('2027-01-01')[0], '2026-12-28')
  assert.equal(monthGrid(start).length, 42)
  assert.equal(shift(start, 1), '2027-01-01')
  assert.equal(shift('2028-02-28', 1), '2028-02-29')
})
test('Tittel, dato og tid skal være gyldige', () => {
  assert.ok(valid(t))
  for (const patch of [
    { title: ' ' },
    { day: '2026-02-29' },
    { time: '23:61' },
    { time: '24:00' },
    { day: '' },
  ]) {
    assert.equal(valid({ ...t, ...patch }), false)
  }
})
test('Forfalte og fullførte oppgaver varsles ikke', () => {
  const later = { ...t, time: '18:00' }
  assert.deepEqual(alarms([later, t, { ...t, done: true }], 0), [t, later])
  assert.deepEqual(alarms([later, t], when(t).getTime()), [later])
})
test('Utsettelse etter fristen regnes fra nå og krysser midnatt', () => {
  const next = postpone({ ...t, done: true }, new Date('2026-12-31T23:55:00').getTime())
  assert.equal(next.day, '2027-01-01')
  assert.equal(next.time, '00:05')
  assert.equal(next.done, false)
  assert.equal(postpone(t, 0).time, '10:10')
})
