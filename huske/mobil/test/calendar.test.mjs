import test from 'node:test'
import assert from 'node:assert/strict'
import { server, appointments, eventBody, onDay, getEvents, request } from '../calendar.ts'
import { initial } from './gammelt.mjs'
process.env.TZ = 'Europe/Oslo'
const e = { id: 'a', title: 'Hyttetur', allDay: true, start: '2026-12-30', end: '2027-01-02' }
test('Bare HTTPS-adresser uten bruker, parametere eller sti', () => {
  assert.equal(server('lab.eksempel.no'), 'https://lab.eksempel.no')
  for (const s of [
    'http://lab.eksempel.no',
    'lab.eksempel.no/api',
    'https://user@lab.eksempel.no',
    'lab.eksempel.no?q=1',
  ])
    assert.throws(() => server(s))
})
test('Heldag bruker eksklusiv sluttdato. Private tilleggsfelt utelates.', () => {
  assert.deepEqual(appointments({ events: [{ ...e, note: 'notat' }] }), [e])
  assert.equal(onDay(e, '2027-01-01'), 'Hele dagen')
  assert.equal(onDay(e, '2027-01-02'), null)
  assert.throws(() => appointments({}))
})
test('Avtale vises i lokal tid på begge sider av midnatt', () => {
  const meeting = { ...e, allDay: false, start: '2026-12-31T22:30:00Z', end: '2027-01-01T00:00:00Z' }
  assert.equal(onDay(meeting, '2026-12-31'), '23:30')
  assert.equal(onDay(meeting, '2027-01-01'), 'Pågår')
  assert.equal(onDay(meeting, '2027-01-02'), null)
})
test('Privat får tittel og 30 minutter, aldri notater eller liste', () => {
  const t = { ...initial('2026-12-31').tasks[1], time: '23:55' }
  assert.deepEqual(eventBody(t), {
    title: t.title,
    allDay: false,
    calendar: 'privat',
    date: '2026-12-31',
    start: '23:55',
    endDate: '2027-01-01',
    end: '00:25',
    repeat: 'none',
    reminder: 'none',
  })
})
test('Henter riktig datointervall med brukerens tilgang og håndterer avvist lagring', async (t) => {
  const c = { origin: server('lab.eksempel.no'), token: 'test' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ events: [e] }))
  assert.deepEqual(await getEvents(c, e.start, e.end, new AbortController().signal), [e])
  const [url, opts] = fetch.mock.calls[0].arguments
  assert.equal(url, c.origin + '/api/kalender?from=2026-12-30&to=2027-01-02')
  assert.equal(opts.headers.Authorization, 'Bearer test')
  assert.equal(opts.credentials, 'omit')
  fetch.mock.mockImplementation(async () => new Response(null, { status: 409 }))
  await assert.rejects(request(c, '/api/kalender/events', {}), /409/)
  assert.equal(fetch.mock.callCount(), 2)
})
