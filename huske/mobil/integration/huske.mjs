import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { exchangeHuske, switchPlan } from '../huskeSync.ts'
import { initial } from '../test/gammelt.mjs'
import { scope } from '../reconcile.ts'
import { request } from '../calendar.ts'

process.env.HUSKE_DB = ':memory:'
process.env.NODE_ENV = 'test'
delete process.env.HA_URL
delete process.env.HA_TOKEN
const { lagApp } = await import('../../src/app.js')
const app = lagApp({ log: () => {} })
const server = app.server()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
after(() => {
  server.close()
  app.stopp()
})
const origin = 'http://127.0.0.1:' + server.address().port
const guest = { origin, token: '' }
await request(guest, '/api/oppsett', {
  brukernavn: 'testperson',
  passord: 'lokaltest-1234',
  navn: 'Test',
})
const login = await request(guest, '/finans/api/auth/token', {
  username: 'testperson',
  password: 'lokaltest-1234',
})
const c = { origin, token: login.token, account: String(login.user.id) }
function phone() {
  let data = switchPlan(initial('2026-12-19'), scope(c))
  return {
    get data() {
      return data
    },
    sync: () =>
      exchangeHuske(
        c,
        () => data,
        (next) => {
          data = next
        }
      ),
  }
}
const task = {
  id: 'lokal',
  title: 'Tannlege',
  day: '2027-01-21',
  time: '10:00',
  list: 'ny',
  note: 'Time',
  flag: true,
  done: false,
  alert: false,
}
test('To enheter og eksisterende serverdata, også uten dato', async () => {
  const a = phone(),
    b = phone()
  await request(c, '/api/tasks', { title: 'Fra nett' })
  a.data.lists.push({ id: 'ny', name: 'Prosjekt', color: '#abcdef', icon: 'lists' })
  a.data.tasks.push({ ...task })
  await a.sync()
  await b.sync()
  assert.equal(b.data.tasks.length, 2)
  const t = b.data.tasks.find((x) => x.title === task.title)
  assert.equal(b.data.lists.find((l) => l.id === t.list).name, 'Prosjekt')
  assert.equal(b.data.tasks.find((x) => x.title === 'Fra nett').day, '')
  t.done = true
  a.data.tasks.find((x) => x.title === task.title).note = 'Endret frakoblet'
  await b.sync()
  await a.sync()
  await b.sync()
  assert.ok(a.data.tasks.find((x) => x.title === task.title).done)
  assert.equal(b.data.tasks.find((x) => x.title === task.title).note, 'Endret frakoblet')
  b.data.tasks = b.data.tasks.filter((x) => x.title !== task.title)
  await b.sync()
  await a.sync()
  assert.deepEqual(
    a.data.tasks.map((x) => x.title),
    ['Fra nett']
  )
})
test('Tapt svar gir ikke dobbel oppgave, og samtidig tittelendring bevarer begge', async (t) => {
  const a = phone(),
    b = phone()
  await a.sync()
  a.data.tasks.push({ ...task, list: a.data.lists[0].id, title: 'En gang' })
  const original = globalThis.fetch
  let lost = false
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const response = await original(url, opts)
    if (!lost && url.endsWith('/api/tasks') && opts.method === 'POST') {
      lost = true
      throw Error('Tapt svar')
    }
    return response
  })
  await assert.rejects(a.sync(), /Tapt svar/)
  await a.sync()
  await b.sync()
  assert.equal(b.data.tasks.filter((x) => x.title === 'En gang').length, 1)
  a.data.tasks.find((x) => x.title === 'En gang').title = 'På A'
  b.data.tasks.find((x) => x.title === 'En gang').title = 'På B'
  await a.sync()
  assert.ok((await b.sync()).conflict)
  await b.sync()
  await a.sync()
  assert.equal(a.data.tasks.filter((x) => /^På [AB]$/.test(x.title)).length, 2)
  const before = JSON.stringify(a.data)
  await a.sync()
  assert.equal(JSON.stringify(a.data), before)
})
test('Endringer fra nettet, liste med nytt navn og sletting', async () => {
  const a = phone()
  const { list } = await request(c, '/api/tasks/lists', { name: 'Fra serveren' })
  const { item } = await request(c, '/api/tasks', { title: 'På serveren', list: list.id })
  await a.sync()
  await request(c, '/api/tasks/lists/' + list.id, { name: 'Nytt navn' }, undefined, 'PATCH')
  await a.sync()
  const l = a.data.lists.find((l) => l.name === 'Nytt navn')
  assert.equal(a.data.tasks.find((x) => x.title === 'På serveren').list, l.id)
  await request(c, '/api/tasks/' + item.id, undefined, undefined, 'DELETE')
  await a.sync()
  assert.ok(!a.data.tasks.some((x) => x.title === 'På serveren'))
})
