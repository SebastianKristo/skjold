// Kjør med Node 22.24 eller nyere fra huske/mobil i samle-repoet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initial } from '../test/gammelt.mjs'
import { transfer } from '../transfer.ts'
import { attach, scope, removeTask } from '../reconcile.ts'
import { exchange } from '../../../lab/server/kalender/huske-sync.js'
process.env.TZ = 'Europe/Oslo'
const connection = { account: 'test', origin: 'https://lab.eksempel.no', token: 'test' }
const owner = scope(connection)
function phone() {
  let state = { ...initial('2026-12-24'), tasks: [], syncing: owner }
  return {
    get tasks() {
      return state.tasks
    },
    add(t) {
      state.tasks.push(attach(t, owner, randomUUID()))
    },
    remove(id) {
      state = removeTask(state, id)
    },
    sync: () =>
      transfer(
        connection,
        () => structuredClone(state),
        (d) => {
          state = structuredClone(d)
        }
      ),
  }
}
test('To telefoner mot samme kalender ved tapt svar, flytting, ferdig og sletting i begge retninger', async (t) => {
  let events = [],
    seen = {},
    lost = true
  const osloAt = (date, hm) => Date.parse(date + 'T' + hm + ':00')
  const oslo = (ms) => {
    const d = new Date(ms)
    return {
      date: [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
      ].join('-'),
      hm: d.toTimeString().slice(0, 5),
    }
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, connection.origin + '/api/kalender/huske-sync')
    const changes = init.body ? JSON.parse(init.body).changes : []
    const result = exchange({ events, seen, changes, extra: {}, oslo, osloAt })
    events = result.events
    seen = result.seen
    if (lost) {
      lost = false
      throw Error('Mistet nett')
    }
    return Response.json({ ...result.reply, account: connection.account })
  })
  const ios = phone(),
    android = phone()
  ios.add(initial('2026-12-24').tasks[2])
  await assert.rejects(ios.sync(), /Mistet nett/)
  await ios.sync()
  await android.sync()
  assert.equal(events.length, 1)
  assert.equal(android.tasks[0].note, '')
  assert.equal(android.tasks[0].title, ios.tasks[0].title)
  android.tasks[0].done = true
  await android.sync()
  await ios.sync()
  assert.equal(ios.tasks[0].done, true)
  events[0] = { ...events[0], title: 'Ny avtale', date: '2027-01-02', endDate: '2027-01-02' }
  await ios.sync()
  assert.equal(ios.tasks[0].day, '2027-01-02')
  assert.equal(ios.tasks[0].title, 'Ny avtale')
  ios.remove(ios.tasks[0].id)
  await ios.sync()
  await android.sync()
  assert.equal(events.length, 0)
  assert.equal(android.tasks.length, 0)
  events.push({
    id: 'loc-1234567890',
    title: 'Tur',
    calendar: 'privat',
    date: '2027-02-01',
    start: '14:30',
    end: '16:00',
  })
  await android.sync()
  android.tasks[0].time = '15:00'
  await android.sync()
  assert.equal(events[0].start, '15:00')
  assert.equal(events[0].end, '16:30')
  events = []
  await android.sync()
  assert.equal(android.tasks.length, 0)
})
