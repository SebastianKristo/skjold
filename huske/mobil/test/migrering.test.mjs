import test from 'node:test'
import assert from 'node:assert/strict'
import { migrerFiler, lesLager, filnavn, MERKE } from '../migrer.ts'
import { innboks } from '../modell.ts'
import { gammelPlan, filer, EIER, EIER2 } from './gammelt.mjs'

test('Ekte gammelt format: hver konto og gjesten får sitt eget lager, og ingenting mistes', () => {
  const f = filer({ 'plan.json': JSON.stringify(gammelPlan()) })
  assert.equal(migrerFiler(f), 'flyttet')
  const a = lesLager(f, EIER), b = lesLager(f, EIER2), g = lesLager(f)
  assert.deepEqual(a.task.map((t) => t.title), ['Fra serveren', 'Bare her', 'Møte'])
  const t = a.task[0]
  assert.deepEqual([t.due, t.time, t.rep, t.alarm, t.flag, t.note], ['2026-12-28', '10:00', 'weekly', 0, true, 'Les på\nto linjer'])
  assert.deepEqual(t.subs, [{ id: 'a', n: 'Første', done: true }, { id: 'b', n: 'Andre', done: false }])
  assert.equal(a.task[1].due, null)
  assert.equal(a.task[1].alarm, null)
  assert.equal(a.task[2].kal.key, 'hk-abc')
  assert.deepEqual(a.vaner[0].dates, ['2026-12-02'])
  assert.equal(innboks(a).id, 'mine-ola')
  assert.ok(a.list.some((l) => l.id === 'hjem1234' && l.shared && l.name === 'Hjem 🏡'))
  assert.equal(a.list.find((l) => l.id === a.task[1].list).name, 'Ny lokal liste')
  assert.ok(a.task.every((x) => /^[A-Za-z0-9_-]{8,64}$/.test(x.id)))
  assert.deepEqual(Object.values(a.mirror.tasks).map((x) => x.id), [7, 8])
  assert.equal(a.gammel, true)
  assert.deepEqual(b.task.map((x) => x.title), ['Annen konto'])
  assert.deepEqual(g.task.map((x) => x.title), ['Gjestens'])
  assert.equal(g.eier, undefined)
  assert.ok(f.m.has('plan.json'), 'gammel kopi beholdes')
})
test('ID-ene blir de samme hver gang, så et nytt forsøk ikke gir dobbelt', () => {
  const kjor = () => { const f = filer({ 'plan.json': JSON.stringify(gammelPlan()) }); migrerFiler(f, 1); return [...f.m].sort() }
  assert.deepEqual(kjor(), kjor())
})
test('Avbrutt migrering på hvert mulige sted: neste start gir samme resultat', () => {
  const start = { 'plan.json': JSON.stringify(gammelPlan()) }
  const fasit = filer(start)
  migrerFiler(fasit, 1)
  for (let n = 0; n < 4; n++) {
    const f = filer(start)
    f.stopp(n)
    assert.throws(() => migrerFiler(f, 1), /Strømmen/)
    assert.equal(f.m.get('plan.json'), start['plan.json'])
    assert.ok(!f.m.has(MERKE))
    f.stopp(Infinity)
    assert.equal(migrerFiler(f, 1), 'flyttet')
    assert.deepEqual([...f.m].sort(), [...fasit.m].sort())
  }
})
test('Ødelagt hovedfil bruker forrige kopi. Er begge ødelagt, stopper den og rører ingenting', () => {
  const f = filer({ 'plan.json': '{"tasks":[', 'plan-forrige.json': JSON.stringify(gammelPlan()) })
  assert.equal(migrerFiler(f), 'flyttet')
  assert.equal(lesLager(f, EIER).task.length, 3)
  const d = filer({ 'plan.json': '{' })
  assert.throws(() => migrerFiler(d))
  assert.deepEqual([...d.m], [['plan.json', '{']])
})
test('Den gamle kopien fjernes først etter 30 dager og bare når de nye filene kan leses', () => {
  const f = filer({ 'plan.json': JSON.stringify(gammelPlan()) })
  migrerFiler(f, 1)
  migrerFiler(f, 29 * 864e5)
  assert.ok(f.m.has('plan.json'))
  const god = f.m.get(filnavn(EIER))
  f.m.set(filnavn(EIER), '{"v":5}')
  migrerFiler(f, 40 * 864e5)
  assert.ok(f.m.has('plan.json'))
  f.m.set(filnavn(EIER), god)
  migrerFiler(f, 40 * 864e5)
  assert.ok(!f.m.has('plan.json'))
  assert.equal(migrerFiler(f, 50 * 864e5), 'ferdig')
})
test('Ny installasjon får ingen eksempler', () => {
  const f = filer()
  assert.equal(migrerFiler(f), 'ny')
  assert.equal(lesLager(f), undefined)
})
