// Kjøres mot den ekte Huske-serveren i minnet: node --test integration/v6.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from '../calendar.ts'
import * as M from '../modell.ts'
import { scope } from '../reconcile.ts'
import { runde } from '../runde.ts'
import { brukMin, taMedGjest, NettFeil } from '../synk6.ts'
import { nesteId } from '../sha.ts'

const mappe = mkdtempSync(join(tmpdir(), 'huske-v6-'))
Object.assign(process.env, { HUSKE_DB: ':memory:', NODE_ENV: 'test', DATA_DIR: mappe, HUSKE_DATA: mappe, HUSKE6: '1' })
delete process.env.HA_URL
const { lagApp } = await import('../../src/app.js')
const app = lagApp({ log: () => {} }), server = app.server()
await new Promise((r) => server.listen(0, '127.0.0.1', r))
after(() => { server.close(); server.closeAllConnections?.(); app.stopp(); rmSync(mappe, { recursive: true, force: true }) })
const origin = 'http://127.0.0.1:' + server.address().port, gjest = { origin, token: '' }
await request(gjest, '/api/oppsett', { brukernavn: 'test-a', passord: 'lokaltest-1234', navn: 'Test A' })
const inn = async (n) => { const r = await request(gjest, '/finans/api/auth/token', { username: n, password: 'lokaltest-1234' }); return { origin, token: r.token, account: String(r.user.id) } }
const a = await inn('test-a')
await request(a, '/api/admin/brukere', { brukernavn: 'test-b', passord: 'lokaltest-1234', navn: 'Test B', name: 'Test B', username: 'test-b', password: 'lokaltest-1234' })
const b = await inn('test-b')

function telefon(c, start) {
  const eier = scope(c), klient = M.nyId()
  let l = start ?? M.tomtLager(eier)
  return {
    get l() { return l }, set l(x) { l = x },
    gjor(...e) { const r = M.utfor(l, e); l = r.lager; return r.angre },
    angre(x) { l = M.angre(l, x) },
    synk: (send) => runde(c, eier, klient, { les: () => l, lagre: (x) => { l = JSON.parse(JSON.stringify(x)) } }, send),
    t: (navn) => l.task.find((x) => x.title === navn),
  }
}
const uten404 = (t) => { const f = globalThis.fetch; t.mock.method(globalThis, 'fetch', (u, o) => (String(u).includes('/v6') ? Promise.resolve(new Response('{}', { status: 404 })) : f(u, o))) }

test('To telefoner: mapper, lister, oppgaver med alle felt, kommentarer, sletting og angring', async () => {
  const x = telefon(a), y = telefon(a)
  const [mp, li, op, ko] = [M.nyId(), M.nyId(), M.nyId(), M.nyId()]
  x.gjor({ kind: 'folder', id: mp, ny: { name: 'Hytta' } }, { kind: 'list', id: li, ny: { name: 'Hage', folder: mp, sections: [{ id: 'sek1', n: 'Vår' }] } })
  const alt = { title: 'Klippe hekken', note: 'Husk saks', list: li, section: 'sek1', due: '2027-01-09', time: '10:00', rep: 'weekly', alarm: 1440, prio: 2, flag: true, tags: ['hage'], subs: [{ id: 'd1', n: 'Finne saksa', done: false }], link: 'https://eksempel.no/', pos: 3 }
  x.gjor({ kind: 'task', id: op, ny: alt }, { kind: 'comment', id: ko, ny: { task: op, text: 'Hei' } })
  assert.equal((await x.synk()).art, 'v6')
  await y.synk()
  const t = y.t('Klippe hekken')
  assert.deepEqual(Object.fromEntries(Object.keys(alt).map((k) => [k, t[k]])), alt)
  assert.equal(y.l.comment[0].text, 'Hei')
  assert.equal(M.sti(y.l, t.list), 'Hytta › Hage')
  assert.ok(!y.l.list.some((l) => l.id === M.LOKAL_INNBOKS))
  const slettet = y.gjor({ kind: 'task', id: op, slett: true })
  await y.synk(); await x.synk()
  assert.equal(x.l.task.length, 0)
  y.angre(slettet)
  await y.synk(); await x.synk()
  assert.equal(x.t('Klippe hekken').note, 'Husk saks')
  assert.equal(x.l.comment.length, 1)
  const uten = x.gjor({ kind: 'folder', id: mp, slett: true })
  await x.synk(); await y.synk()
  assert.equal(M.finn(y.l, 'list', li).folder, null)
  x.angre(uten)
  await x.synk(); await y.synk()
  assert.equal(M.finn(y.l, 'list', li).folder, mp)
  assert.equal(M.finn(x.l, 'list', li).folder, mp)
  assert.equal(x.l.ko.length + x.l.konflikter.length + y.l.konflikter.length, 0)
  // Fullført på begge uten nett: én neste, ikke to.
  const nu = new Date('2027-01-09T12:00:00').getTime()
  x.gjor(...M.fullfor(x.l, [op], nu)); y.gjor(...M.fullfor(y.l, [op], nu))
  await x.synk(); await y.synk(); await x.synk()
  assert.equal(x.l.task.length, 2)
  assert.equal(M.finn(x.l, 'task', nesteId(op)).due, '2027-01-16')
})
test('Samtidig endring: ulike felt flettes, samme felt gir konflikt med «Bruk min»', async () => {
  const x = telefon(a), y = telefon(a), id = M.nyId()
  x.gjor({ kind: 'task', id, ny: { title: 'Felles' } })
  await x.synk(); await y.synk()
  x.gjor({ kind: 'task', id, set: { title: 'Fra X', prio: 1 } }); y.gjor({ kind: 'task', id, set: { title: 'Fra Y', flag: true } })
  await x.synk(); await y.synk()
  assert.deepEqual([M.finn(y.l, 'task', id).title, M.finn(y.l, 'task', id).prio, M.finn(y.l, 'task', id).flag], ['Fra X', 1, true])
  assert.equal(y.l.konflikter[0].art, 'felt')
  y.l = brukMin(y.l, y.l.konflikter[0])
  await y.synk(); await x.synk()
  assert.equal(M.finn(x.l, 'task', id).title, 'Fra Y')
  // Sletting mot endring: endringen vinner, og brukeren får vite det.
  y.gjor({ kind: 'task', id, set: { note: 'Ny info' } }); x.gjor({ kind: 'task', id, slett: true })
  await y.synk(); await x.synk()
  assert.equal(M.finn(x.l, 'task', id).note, 'Ny info')
  assert.equal(x.l.konflikter[0].art, 'sletting')
  // Endring mot sletting: tilby å beholde.
  x.l = { ...x.l, konflikter: [] }
  x.gjor({ kind: 'task', id, slett: true }); await x.synk()
  y.gjor({ kind: 'task', id, set: { prio: 3 } }); await y.synk()
  assert.equal(M.finn(y.l, 'task', id), undefined)
  y.l = brukMin(y.l, y.l.konflikter[0])
  await y.synk(); await x.synk()
  assert.equal(M.finn(x.l, 'task', id).prio, 3)
})
test('Tapt svar sendes på nytt uten å gjøre noe to ganger, også etter omstart', async (t) => {
  const x = telefon(a), id = M.nyId()
  await x.synk()
  x.gjor({ kind: 'task', id, ny: { title: 'Én gang' } })
  const f = globalThis.fetch
  let tapt = false
  t.mock.method(globalThis, 'fetch', async (u, o) => { const r = await f(u, o); if (!tapt && o?.method === 'POST') { tapt = true; throw TypeError('Tapt') } return r })
  await assert.rejects(x.synk())
  assert.equal(x.l.ko.length, 1)
  x.gjor({ kind: 'task', id, set: { title: 'Endret mens vi ventet' } })
  assert.equal(x.l.ko.length, 2)
  const omstart = telefon(a, JSON.parse(JSON.stringify(x.l)))
  await omstart.synk()
  const y = telefon(a); await y.synk()
  assert.equal(y.l.task.filter((q) => q.id === id).length, 1)
  assert.equal(M.finn(y.l, 'task', id).title, 'Endret mens vi ventet')
})
test('Kontoer blandes ikke, og avviste endringer beholdes med feilmerke', async () => {
  const x = telefon(b)
  await x.synk()
  assert.equal(x.l.task.length, 0)
  const id = M.nyId()
  x.gjor({ kind: 'task', id, ny: { title: 'For langt notat', note: 'n'.repeat(2001) } })
  await x.synk()
  assert.ok(M.finn(x.l, 'task', id).feil)
  await x.synk()
  assert.equal(M.finn(x.l, 'task', id).note.length, 2001)
  x.gjor({ kind: 'task', id, set: { note: 'kort' } })
  assert.equal(M.finn(x.l, 'task', id).feil, undefined)
  await x.synk()
  const y = telefon(b); await y.synk()
  assert.equal(y.l.task[0]?.note, 'kort')
})
test('Gjestens oppgaver blir med når brukeren sier ja, og bare én gang', async () => {
  let g = M.tomtLager()
  const mp = M.nyId(), li = M.nyId()
  g = M.utfor(g, [{ kind: 'folder', id: mp, ny: { name: 'Gjestemappe' } }, { kind: 'list', id: li, ny: { name: 'Gjesteliste', folder: mp } }, { kind: 'task', id: M.nyId(), ny: { title: 'I innboksen' } }, { kind: 'task', id: M.nyId(), ny: { title: 'I listen', list: li } }]).lager
  const x = telefon(b); await x.synk()
  const n = x.l.task.length
  x.l = taMedGjest(taMedGjest(x.l, g), g)
  await x.synk()
  const y = telefon(b); await y.synk()
  assert.equal(y.l.task.length, n + 2)
  assert.equal(M.sti(y.l, y.t('I listen').list), 'Gjestemappe › Gjesteliste')
  assert.equal(M.innboks(y.l).id, y.t('I innboksen').list)
})
test('Vedlegg: opplasting, samme fil på nytt, sletting og angring. Feil type merkes', async () => {
  const x = telefon(a), id = M.nyId(), fil = M.nyId(), feil = M.nyId()
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  const send = async (c, v) => {
    const r = await fetch(c.origin + '/api/huske/v6/files/' + v.id + '?task=' + v.task + '&name=' + encodeURIComponent(v.name), { method: 'PUT', body: v.name === 'feil.txt' ? 'hei' : png, headers: { Authorization: 'Bearer ' + c.token, 'Huske-Klient': '6' } })
    if (!r.ok) throw new NettFeil(r.status)
    return r.json()
  }
  x.gjor({ kind: 'task', id, ny: { title: 'Med bilde' } }, { kind: 'file', id: fil, ny: { task: id, name: 'bilde.png', venter: true } }, { kind: 'file', id: feil, ny: { task: id, name: 'feil.txt', venter: true } })
  await x.synk(send)
  assert.equal(M.finn(x.l, 'file', fil).mime, 'image/png')
  assert.ok(!M.finn(x.l, 'file', fil).venter)
  assert.match(M.finn(x.l, 'file', feil).feil, /støttes ikke/)
  const an = x.gjor({ kind: 'file', id: fil, slett: true })
  await x.synk(send)
  const y = telefon(a); await y.synk()
  assert.ok(!M.finn(y.l, 'file', fil))
  x.angre(an); await x.synk(send); await y.synk()
  assert.equal(M.finn(y.l, 'file', fil).name, 'bilde.png')
})
test('Eldre server: den gamle synken brukes. Når serveren får v6, kobles de samme oppgavene uten dobbeltvisning', async (t) => {
  const x = telefon(b), y = telefon(b)
  await y.synk()
  y.gjor(...y.l.task.map((q) => ({ kind: 'task', id: q.id, slett: true }))); await y.synk()
  const id = M.nyId(), id2 = M.nyId()
  uten404(t)
  x.gjor({ kind: 'task', id, ny: { title: 'Gammel vei', note: 'n', due: '2027-02-01', time: '08:00', prio: 3, tags: ['viktig'], rep: 'daily' } }, { kind: 'task', id: id2, ny: { title: 'Skal slettes' } })
  assert.equal((await x.synk()).art, 'gammel')
  assert.equal(x.l.gammel, true)
  assert.equal(x.t('Gammel vei').prio, 3)
  await x.synk()
  assert.equal(x.l.task.length, 2)
  t.mock.restoreAll()
  x.gjor({ kind: 'task', id, set: { note: 'Endret uten nett' } }, { kind: 'task', id: id2, slett: true })
  assert.equal((await x.synk()).art, 'v6')
  assert.equal(x.l.gammel, undefined)
  assert.equal(x.l.mirror, undefined)
  assert.equal(x.l.task.length, 1)
  await y.synk()
  assert.deepEqual(y.l.task.map((q) => [q.title, q.note, q.prio, q.tags, q.rep]), [['Gammel vei', 'Endret uten nett', 3, ['viktig'], 'daily']])
})
test('404 på en konto som alt bruker v6, bytter ikke synk og mister ikke køen', async (t) => {
  const x = telefon(a)
  await x.synk()
  uten404(t)
  x.gjor({ kind: 'task', id: M.nyId(), ny: { title: 'Venter' } })
  await assert.rejects(x.synk(), /404/)
  assert.equal(x.l.gammel, undefined)
  assert.equal(x.l.ko.length, 1)
})
test('Klokken på telefonen går for fort: serveren retter doneAt, og oppgaven kan åpnes igjen uten konflikt', async () => {
  const x = telefon(a), id = M.nyId()
  await x.synk()
  x.gjor({ kind: 'task', id, ny: { title: 'Feil klokke' } }); await x.synk()
  x.gjor(...M.fullfor(x.l, [id], Date.now() + 5 * 86400000)); await x.synk(); await x.synk()
  assert.ok(M.finn(x.l, 'task', id).doneAt <= Date.now() + 1000)
  x.gjor(...M.aapne(x.l, id)); await x.synk()
  assert.equal(M.finn(x.l, 'task', id).done, false)
  assert.equal(x.l.ko.length + x.l.konflikter.length, 0)
})
