import test from 'node:test'
import assert from 'node:assert/strict'
import { lagButikk } from '../butikk.ts'
import { filnavn } from '../migrer.ts'
import { gammelPlan } from './gammelt.mjs'

function disk(start = {}) {
  const f = new Map(Object.entries(start)), forrige = new Map()
  return { f, forrige, full: false, les: (n) => f.get(n), skriv(n, t) { if (this.full) throw Error('full'); if (f.has(n)) forrige.set(n, f.get(n)); f.set(n, t) }, slett: (n) => { f.delete(n); forrige.delete(n) } }
}
const lag = (d) => lagButikk(d, (n) => d.forrige.get(n))
const ny = (id, title) => ({ kind: 'task', id, ny: { title } })

test('hver konto har sitt eget lager, og gjesten sitt', () => {
  const d = disk(), b = lag(d)
  b.aapne(); b.gjor([ny('g', 'Gjest')])
  b.aapne('["https://a.eksempel.no","1"]'); assert.equal(b.lager.task.length, 0)
  b.gjor([ny('a', 'Konto A')]); assert.equal(b.lager.ko.length, 1)
  b.aapne('["https://a.eksempel.no","2"]'); assert.equal(b.lager.task.length, 0)
  b.aapne('["https://a.eksempel.no","1"]'); assert.deepEqual(b.lager.task.map((t) => t.title), ['Konto A'])
  b.aapne(); assert.deepEqual(b.lager.task.map((t) => t.title), ['Gjest'])
  // Alt er på disken: en ny start ser det samme.
  const c = lag(d); c.aapne('["https://a.eksempel.no","1"]')
  assert.equal(c.lager.ko.length, 1)
  assert.equal(c.klient(), b.klient())
})
test('full disk endrer ingenting og sier fra', () => {
  const d = disk(), b = lag(d)
  b.aapne(); b.gjor([ny('a', 'A')])
  d.full = true
  assert.equal(b.gjor([ny('b', 'B')]), null)
  assert.equal(b.lager.task.length, 1)
  assert.match(b.hent().feil, /Kunne ikke lagre/)
  d.full = false
  assert.ok(b.gjor([ny('b', 'B')]))
  assert.equal(b.hent().feil, '')
})
test('skadet fil åpnes fra forrige utgave, og feiler heller enn å starte tomt', () => {
  const d = disk(), b = lag(d)
  b.aapne(); b.gjor([ny('a', 'A')]); b.gjor([ny('b', 'B')])
  d.f.set(filnavn(), '{"v":6,"task":[')
  const c = lag(d); c.aapne()
  assert.deepEqual(c.lager.task.map((t) => t.title), ['A'])
  d.forrige.clear()
  const e = lag(d); e.aapne()
  assert.equal(e.lager, null)
  assert.match(e.hent().feil, /Ingenting er slettet/)
  assert.equal(d.f.get(filnavn()), '{"v":6,"task":[')
})
test('en sen synk kan ikke skrive i lageret til en annen konto', () => {
  const b = lag(disk())
  b.aapne('["https://a.eksempel.no","1"]'); const gammelt = { ...b.lager, rev: 9 }
  b.aapne('["https://a.eksempel.no","2"]')
  assert.equal(b.sett(gammelt), false)
  assert.equal(b.lager.rev, 0)
})
test('gjestens oppgaver flyttes til kontoen én gang, også når skrivingen stopper midt i', () => {
  const d = disk(), b = lag(d)
  b.aapne(); b.gjor([ny('g', 'Gjest')])
  b.aapne('["https://a.eksempel.no","1"]')
  const skriv = d.skriv.bind(d)
  d.skriv = (n, t) => { if (n === filnavn()) throw Error('stopp'); skriv(n, t) }
  assert.equal(b.taMedGjest(), true)
  d.skriv = skriv
  assert.equal(b.taMedGjest(), true)
  assert.deepEqual(b.lager.task.map((t) => t.title), ['Gjest'])
  assert.equal(b.gjest().task.length, 0)
})
test('gamle data flyttes når butikken åpnes', () => {
  const d = disk({ 'plan.json': JSON.stringify(gammelPlan()) }), b = lag(d)
  b.aapne()
  assert.equal(b.flyttet, true)
  assert.ok(b.lager.task.length > 0)
  assert.ok(d.f.has('plan.json'))
})
