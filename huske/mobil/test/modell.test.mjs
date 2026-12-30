import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../modell.ts'
import { nesteId } from '../sha.ts'

const konto = () => ({ ...M.tomtLager('eier'), rev: 1 })
const gjor = (l, ...e) => M.utfor(l, e)
const T = (id, o = {}) => ({ kind: 'task', id, ny: { title: id, ...o } })
const M1 = { kind: 'folder', id: 'mappe-01', ny: { name: 'Hytta' } }
const L1 = { kind: 'list', id: 'liste-01', ny: { name: 'Garasje', folder: 'mappe-01' } }
const uten = (l) => ({ ...l, ko: [], task: [...l.task].sort((a, b) => a.id.localeCompare(b.id)), list: [...l.list].sort((a, b) => a.id.localeCompare(b.id)) })

test('Fjernet mappe frigjør listene, og Angre legger dem tilbake', () => {
  const l = gjor(konto(), M1, L1, T('oppgave-1', { list: 'liste-01' })).lager
  const r = gjor({ ...l, ko: [] }, { kind: 'folder', id: 'mappe-01', slett: true })
  assert.equal(r.lager.folder.length, 0)
  assert.equal(M.finn(r.lager, 'list', 'liste-01').folder, null)
  assert.equal(r.lager.task.length, 1)
  assert.deepEqual(r.lager.ko.map((o) => [o.kind, !!o.delete]), [['folder', true]])
  const a = M.angre(r.lager, r.angre)
  assert.deepEqual(uten(a), uten(l))
})
test('Sletting av oppgave: Angre gir tilbake alle felt, kommentarer og vedlegg', () => {
  const alt = { title: 'Alt', note: 'n', due: '2027-01-01', time: '10:00', rep: 'weekly', alarm: 1440, prio: 3, flag: true, tags: ['a'], subs: [{ id: 's', n: 'del', done: true }], link: 'https://eksempel.no/', pos: 5, snoozeUntil: 9 }
  let l = gjor(konto(), T('oppgave-1', alt), { kind: 'comment', id: 'komment-1', ny: { task: 'oppgave-1', text: 'Hei' } }, { kind: 'file', id: 'vedlegg-1', ny: { task: 'oppgave-1', name: 'b.png', lokal: 'x' } }).lager
  l = { ...l, ko: [] }
  const r = gjor(l, { kind: 'task', id: 'oppgave-1', slett: true })
  assert.equal(r.lager.comment.length + r.lager.file.length + r.lager.task.length, 0)
  assert.deepEqual(uten(M.angre(r.lager, r.angre)), uten(l))
  const sendt = { ...r.lager, ko: r.lager.ko.map((o) => ({ ...o, sendt: true })) }
  const ko = M.angre(sendt, r.angre).ko
  assert.equal(ko.length, 2)
  assert.equal(ko[1].revive, true)
  assert.deepEqual(Object.keys(ko[1].set).sort(), [...M.FELT.task].sort())
})
test('Angre setter bare tilbake det handlingen endret', () => {
  const l = gjor(konto(), T('oppgave-1')).lager
  const r = gjor(l, { kind: 'task', id: 'oppgave-1', set: { prio: 2 } })
  const senere = gjor(r.lager, { kind: 'task', id: 'oppgave-1', set: { title: 'Ny tittel' } }).lager
  const a = M.angre(senere, r.angre).task[0]
  assert.deepEqual([a.title, a.prio], ['Ny tittel', 0])
})
test('Fullføring av gjentakelse lager én neste, også etter 31., og Angre fjerner den', () => {
  const nu = new Date('2027-02-10T12:00:00').getTime()
  const l = gjor(konto(), T('oppgave-1', { due: '2027-01-31', rep: 'monthly', subs: [{ id: 's', n: 'x', done: true }] })).lager
  const r = gjor(l, ...M.fullfor(l, ['oppgave-1'], nu))
  const ny = M.finn(r.lager, 'task', nesteId('oppgave-1'))
  assert.deepEqual([ny.due, ny.done, ny.subs[0].done], ['2027-02-28', false, false])
  assert.equal(gjor(r.lager, ...M.fullfor(r.lager, ['oppgave-1'], nu)).lager.task.length, 2)
  assert.deepEqual(uten(M.angre(r.lager, r.angre)), uten(l))
  const igjen = gjor(r.lager, ...M.aapne(r.lager, 'oppgave-1')).lager
  assert.equal(M.finn(igjen, 'task', 'oppgave-1').rep, 'none')
  assert.equal(igjen.task.length, 2)
})
test('Køen slår sammen usendte endringer, men rører aldri det som er sendt', () => {
  let l = { ...gjor(konto(), T('oppgave-1')).lager, ko: [] }
  l = { ...l, task: l.task.map((t) => ({ ...t, rev: 7 })) }
  l = gjor(l, { kind: 'task', id: 'oppgave-1', set: { title: 'A' } }).lager
  l = gjor(l, { kind: 'task', id: 'oppgave-1', set: { title: 'B', prio: 1 } }).lager
  assert.equal(l.ko.length, 1)
  assert.deepEqual([l.ko[0].set, l.ko[0].was, l.ko[0].base], [{ title: 'B', prio: 1 }, { title: 'oppgave-1', prio: 0 }, 7])
  l = { ...l, ko: l.ko.map((o) => ({ ...o, sendt: true })) }
  l = gjor(l, { kind: 'task', id: 'oppgave-1', set: { title: 'C' } }).lager
  assert.equal(l.ko.length, 2)
  assert.equal(l.ko[1].was.title, 'B')
  const tilbake = gjor(gjor({ ...l, ko: [] }, { kind: 'task', id: 'oppgave-1', set: { flag: true } }).lager, { kind: 'task', id: 'oppgave-1', set: { flag: false } }).lager
  assert.equal(tilbake.ko.length, 0)
})
test('Slettet liste: oppgavene flyttes eller slettes først. Innboksen kan ikke slettes', () => {
  const l = { ...gjor(konto(), M1, L1, T('oppgave-1', { list: 'liste-01', section: 's' })).lager, ko: [] }
  const r = gjor(l, ...M.slettListe(l, 'liste-01', false))
  assert.deepEqual(r.lager.ko.map((o) => o.kind), ['task', 'list'])
  assert.equal(r.lager.task[0].list, M.innboks(l).id)
  assert.deepEqual(uten(M.angre(r.lager, r.angre)), uten(l))
  assert.equal(gjor(l, { kind: 'list', id: M.innboks(l).id, slett: true }).lager.list.length, l.list.length)
  assert.equal(gjor(l, ...M.slettListe(l, 'liste-01', true)).lager.task.length, 0)
})
test('Gjest og gammel synk får ingen kø', () => {
  assert.equal(gjor(M.tomtLager(), T('oppgave-1')).lager.ko.length, 0)
  assert.equal(gjor({ ...konto(), gammel: true }, T('oppgave-1')).lager.ko.length, 0)
})
test('Søk finner ord i mappe, liste, etikett og deloppgave', () => {
  const l = gjor(konto(), M1, L1, T('oppgave-1', { title: 'Male', list: 'liste-01', tags: ['vår'], subs: [{ id: 's', n: 'Kjøpe pensel', done: false }] }), T('oppgave-2')).lager
  for (const s of ['male hytta', 'GARASJE', '#vår', 'pensel']) assert.deepEqual(M.sok(l, l.task, s).map((t) => t.id), ['oppgave-1'], s)
  assert.equal(M.sok(l, l.task, ' ').length, 0)
  assert.equal(M.sti(l, 'liste-01'), 'Hytta › Garasje')
})
test('Lenker må være http eller https', () => {
  assert.equal(M.renLenke('eksempel.no/a'), 'https://eksempel.no/a')
  for (const s of ['javascript:alert(1)', 'file:///a', 'intent://x', 'https://a:b@eksempel.no', 'tull']) assert.equal(M.renLenke(s), undefined, s)
})
test('Neste dato: månedens siste dag, og videre fra den opprinnelige dagen når datoen er passert', () => {
  const neste = (due, idag, rep = 'monthly') => {
    const l = M.utfor(M.tomtLager(), [{ kind: 'task', id: 'x', ny: { title: 'Leie', due, rep } }]).lager
    return M.fullfor(l, ['x'], new Date(idag + 'T12:00:00').getTime()).find((e) => 'ny' in e).ny.due
  }
  assert.equal(neste('2027-01-31', '2027-01-31'), '2027-02-28')
  assert.equal(neste('2027-02-28', '2027-02-28'), '2027-03-28')
  assert.equal(neste('2028-01-31', '2028-01-31'), '2028-02-29')
  assert.equal(neste('2026-10-31', '2026-12-26'), '2026-12-31')
  assert.equal(neste('2026-08-31', '2026-09-30'), '2026-10-31')
  assert.equal(neste('2026-11-26', '2026-12-26'), '2027-01-26')
  assert.equal(neste('2024-02-29', '2027-01-01', 'yearly'), '2027-02-28')
})
