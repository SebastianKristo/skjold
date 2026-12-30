process.env.TZ = 'Europe/Oslo'
import test from 'node:test'
import assert from 'node:assert/strict'
const { planlegg, forskjell, varselTid, lokalTid } = await import('../varselplan.ts')
const t = (o) => ({ id: 'oppgave-1', title: 'Test', list: 'l', due: '2027-03-28', time: '09:00', alarm: 1440, done: false, snoozeUntil: null, ...o })
const V = { paa: true, heldag: '09:00' }
test('«1 dag før» er samme klokkeslett over sommertid, begge veier', () => {
  assert.equal(varselTid(t(), '09:00'), lokalTid('2027-03-27', '09:00'))
  assert.equal(lokalTid('2027-03-28', '09:00') - varselTid(t(), '09:00'), 23 * 3600000)
  assert.equal(varselTid(t({ due: '2027-10-31' }), '09:00'), lokalTid('2027-10-30', '09:00'))
  assert.equal(new Date(varselTid(t({ due: '2027-10-31' }), '09:00')).getHours(), 9)
})
test('Minutter før, heldag, utsatt, ferdig og uten varsel', () => {
  assert.equal(varselTid(t({ alarm: 30 }), '09:00'), lokalTid('2027-03-28', '08:30'))
  assert.equal(varselTid(t({ time: null, alarm: 0 }), '07:15'), lokalTid('2027-03-28', '07:15'))
  assert.equal(varselTid(t({ snoozeUntil: 5 }), '09:00'), 5)
  for (const o of [{ done: true }, { alarm: null }, { due: null }]) assert.equal(varselTid(t(o), '09:00'), null)
})
test('Uendrede varsler beholdes, endrede byttes, slettede avlyses, og ingen blir doble', () => {
  const nu = lokalTid('2027-01-01', '08:00'), a = t(), b = t({ id: 'oppgave-2' })
  const p1 = planlegg([a, b], V, nu)
  assert.equal(new Set(p1.map((x) => x.id)).size, 2)
  assert.deepEqual(forskjell(p1.map((x) => x.id), planlegg([a, b], V, nu)), { avlys: [], nye: [] })
  const d = forskjell([...p1.map((x) => x.id), 'andre-1'], planlegg([{ ...a, title: 'Ny' }], V, nu))
  assert.equal(d.nye.length, 1)
  assert.deepEqual(d.avlys.sort(), p1.map((x) => x.id).sort())
  assert.deepEqual(planlegg([a], { ...V, paa: false }, nu), [])
  assert.deepEqual(planlegg([a], V, lokalTid('2027-04-01', '08:00')), [])
})
