import test from 'node:test'
import assert from 'node:assert/strict'
import * as H from '../hurtig.ts'
import * as M from '../modell.ts'
const NAA = { idag: '2027-01-06', minutt: 600 }
let l = M.utfor(M.tomtLager(), [
  { kind: 'folder', id: 'mappe-hytta', ny: { name: 'Hytta' } },
  { kind: 'list', id: 'liste-garasje', ny: { name: 'Garasje', folder: 'mappe-hytta' } },
  { kind: 'list', id: 'liste-hage', ny: { name: 'Hage', folder: 'mappe-hytta' } },
]).lager
const lagre = (u) => H.lagreUtkast(l, u, NAA, 0).endring.ny
const u = (tekst, o) => H.tomtUtkast({ tekst, ...o })
test('Liste og dato fra teksten, og det samme blir lagret', () => {
  const r = H.les(l, u('Male garasjen på hytta til helgen'), NAA)
  assert.deepEqual([r.listeId, r.valgtDag, r.tittel], ['liste-garasje', '2027-01-09', 'Male garasjen'])
  const t = lagre(u('Male garasjen på hytta til helgen'))
  assert.deepEqual([t.list, t.due, t.title], ['liste-garasje', '2027-01-09', 'Male garasjen'])
})
test('Trykk på en markering beholder ordene og opphever bare det treffet', () => {
  const tekst = 'Ring i morgen om filmen i morgen'
  const a = H.avvis(u(tekst), 5, 13)
  assert.deepEqual(a.avvist, [{ tekst: 'i morgen', nr: 0 }])
  const r = H.les(l, a, NAA)
  assert.equal(r.valgtDag, '2027-01-07')
  assert.ok(r.spenn.every((s) => s.fra !== 5))
})
test('Manuell dato og liste vinner hver for seg, og datoordet blir stående', () => {
  const r = H.les(l, u('Klippe hekken på hytta fredag', { dag: '2027-02-01' }), NAA)
  assert.deepEqual([r.valgtDag, r.listeId], ['2027-02-01', 'liste-hage'])
  assert.match(r.tittel, /fredag/)
  const s = H.les(l, u('Klippe hekken på hytta fredag', { liste: 'liste-garasje' }), NAA)
  assert.deepEqual([s.valgtDag, s.listeId], ['2027-01-08', 'liste-garasje'])
  assert.equal(H.les(l, u('Kjøp melk i morgen', { dag: null }), NAA).valgtDag, null)
})
test('Flere datoer: brukeren velger, og den valgte gjelder', () => {
  const a = u('Møte i morgen eller fredag'), r = H.les(l, a, NAA)
  assert.equal(r.valgtDag, null)
  assert.equal(r.valg.length, 2)
  assert.equal(H.les(l, H.velgDato(a, r, 1), NAA).valgtDag, '2027-01-08')
})
test('Emoji og norske tegn: markeringen dekker riktig tekst', () => {
  const tekst = '🦉🎉 Kjøp blåbær i morgen kl. 18'
  const r = H.les(l, u(tekst), NAA)
  const b = H.biter(tekst, r.spenn)
  assert.equal(b.map((x) => x.tekst).join(''), tekst)
  assert.ok(b.some((x) => x.slag === 'dato' && x.tekst.includes('i morgen')))
  assert.equal(r.tid, '18:00')
  assert.match(r.tittel, /🦉🎉/)
})
test('Avvisning følger teksten og forsvinner når uttrykket slettes', () => {
  const a = H.avvis(u('Film i morgen'), 5, 13)
  assert.equal(H.skriv(a, 'Se Film i morgen').avvist.length, 1)
  assert.equal(H.skriv(a, 'Film i').avvist.length, 0)
})
test('Tom tekst lagres ikke. Bare et datoord blir tittel. Gjentakelse får en dag', () => {
  assert.equal(H.lagreUtkast(l, u('  '), NAA, 0), null)
  assert.ok(lagre(u('i morgen')).title)
  assert.equal(lagre(u('Vask', { rep: 'daily' })).due, '2027-01-06')
})
