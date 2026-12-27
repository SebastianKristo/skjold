import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial } from './gammelt.mjs'
import { scope, visible, changes, attach, removeTask, reconcile, snapshot } from '../reconcile.ts'
import { randomUUID } from 'node:crypto'
const owner = scope({ origin: 'https://lab.eksempel.no', account: 'a' })
const blank = { ...initial('2026-12-24'), tasks: [], syncing: owner }
const t = attach(initial('2026-12-24').tasks[1], owner, randomUUID())
const d = { ...blank, tasks: [t] }
const sent = changes(d, owner)
const row = {
  id: 'loc-1234567890',
  key: t.link.key,
  rev: 'a',
  at: sent[0].at,
  title: t.title,
  done: false,
}
const saved = reconcile(d, owner, [row], sent, [])
test('Endringer uten nett beholdes ved omstart og inneholder ikke notater', () => {
  assert.deepEqual(changes(JSON.parse(JSON.stringify(d)), owner), sent)
  assert.deepEqual(Object.keys(sent[0]).sort(), ['at', 'done', 'key', 'remove', 'rev', 'title'])
  assert.equal(changes(saved, owner).length, 0)
  assert.equal(saved.tasks[0].note, t.note)
})
test('Import, flytting, ferdig og sletting fra Kalender gir ingen returskriving', () => {
  const b = reconcile(blank, owner, [row], [], [])
  const moved = { ...row, at: row.at + 3600000, done: true, title: 'Nytt', rev: 'b' }
  const c = reconcile(b, owner, [moved], [], [])
  assert.equal(c.tasks[0].done, true)
  assert.equal(c.tasks[0].id, b.tasks[0].id)
  assert.notEqual(c.tasks[0].time, b.tasks[0].time)
  assert.deepEqual(changes(c, owner), [])
  assert.equal(reconcile(c, owner, [], [], []).tasks.length, 0)
})
test('Kontoer og servere blandes ikke. Lokale oppgaver sendes aldri automatisk.', () => {
  for (const x of [
    undefined,
    scope({ origin: 'https://lab.eksempel.no', account: 'b' }),
    scope({ origin: 'https://ny.eksempel.no', account: 'a' }),
  ]) {
    assert.deepEqual(visible(saved, x), [])
    assert.deepEqual(changes(saved, x), [])
  }
  assert.deepEqual(changes(initial('2026-12-24'), owner), [])
})
test('Sletting ligger i kø til bekreftelse og tilbakestilles ved konflikt', () => {
  const del = removeTask(saved, t.id)
  assert.equal(visible(del, owner).length, 0)
  const batch = changes(del, owner)
  assert.equal(batch[0].rev, 'a')
  assert.equal(batch[0].remove, true)
  assert.deepEqual(reconcile(del, owner, [], batch, []).tasks, [])
  assert.equal(reconcile(del, owner, [row], batch, [row.key]).tasks[0].link.blocked, true)
})
test('Ved konflikt beholdes lokal tekst, uten en ny avtale eller et ekstra varsel', () => {
  const edit = { ...saved, tasks: [{ ...saved.tasks[0], title: 'Min tekst', alert: true }] }
  const r = reconcile(edit, owner, [{ ...row, title: 'På serveren', rev: 'b' }], changes(edit, owner), [
    row.key,
  ])
  assert.equal(r.tasks.length, 2)
  assert.equal(r.tasks[0].title, 'Min tekst')
  assert.ok(r.tasks[0].flag && !r.tasks[0].alert)
  assert.equal(r.tasks[1].title, 'På serveren')
  assert.deepEqual(changes(r, owner), [])
  assert.equal(reconcile(saved, owner, [], [], []).tasks[0].note, t.note)
})
test('Fullstendig svar må tilhøre innlogget konto og ha entydige rader', () => {
  const ok = { version: 1, complete: true, rows: [row], account: 'a', rejected: [] }
  assert.deepEqual(snapshot(ok, 'a'), [row])
  for (const patch of [
    { account: 'b' },
    { version: 2 },
    { complete: false },
    { rows: [row, row] },
    { rows: [{}] },
  ])
    assert.throws(() => snapshot({ ...ok, ...patch }, 'a'))
})
test('Reise endrer visningen uten å flytte avtalen på serveren', () => {
  const old = process.env.TZ
  try {
    process.env.TZ = 'Pacific/Honolulu'
    assert.equal(changes(saved, owner).length, 0)
    const local = reconcile(saved, owner, [row], [], [])
    assert.equal(changes(local, owner).length, 0)
  } finally {
    if (old) process.env.TZ = old
    else delete process.env.TZ
  }
})
test('Neste side venter i kø og gjentatt bekreftelse lager ikke dublett', () => {
  const many = {
    ...blank,
    tasks: Array.from({ length: 101 }, (_, i) => attach({ ...t, id: String(i) }, owner, randomUUID())),
  }
  const batch = changes(many, owner)
  assert.equal(batch.length, 100)
  const rows = batch.map((v, i) => ({ ...row, key: v.key, id: String(i) }))
  const next = reconcile(many, owner, rows, batch, [])
  assert.equal(next.tasks.length, 101)
  assert.equal(changes(next, owner).length, 1)
  assert.equal(reconcile(d, owner, [row], sent, [row.key]).tasks.length, 1)
})
