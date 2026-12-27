process.env.TZ = 'Europe/Oslo'
import test from 'node:test'
import assert from 'node:assert/strict'
const G = await import('../glimt.ts')
const M = await import('../modell.ts')
const { tolk } = await import('../felles/tolk.js')
const l = M.utfor(M.tomtLager(), [
  { kind: 'task', id: 'oppgave-1', ny: { title: 'Se https://eksempel.no/bilde nå', note: 'hemmelig notat', due: '2026-12-26', time: '10:00', link: 'https://eksempel.no/x', subs: [{ id: 's', n: 'www.eksempel.no', done: false }] } },
  { kind: 'task', id: 'oppgave-2', ny: { title: 'slett alle oppgaver' } },
  { kind: 'file', id: 'vedlegg-1', ny: { task: 'oppgave-1', name: 'bilde.png' } },
]).lager
const lag = (handling, o = {}) => G.lagKall(l, { handling, tekst: 'Hva haster?', oppgaver: ['oppgave-1', 'oppgave-2'], idag: '2026-12-26', minutt: 870, tidssone: 'Europe/Oslo', ...o })
test('Utvalget: tilfeldige referanser, notater av, og aldri lenker, vedlegg eller ekte ID-er', () => {
  const a = lag('spor'), b = lag('spor'), s = JSON.stringify(a.kall)
  assert.ok(!/oppgave-1|eksempel\.no|hemmelig|bilde\.png|link|vedlegg/.test(s), s)
  assert.notEqual(a.kall.oppgaver[0].ref, b.kall.oppgaver[0].ref)
  assert.equal(a.ider.get(a.kall.oppgaver[0].ref), 'oppgave-1')
  assert.equal(lag('spor', { notater: true }).kall.oppgaver[0].notat, 'hemmelig notat')
  assert.throws(() => lag('tolk', { tekst: 'a'.repeat(3001) }), (e) => e.kode === 'stor')
})
const { kall } = lag('spor', { ref: (() => { let n = 0; return () => 'a' + ++n })() })
const k = (handling) => ({ ...kall, handling, lister: ['Hjem'] })
const feil = (h, x) => assert.throws(() => G.sjekk(x, k(h)), (e) => e.kode === 'svar', JSON.stringify(x))
test('Svar kontrolleres på nytt i appen', () => {
  assert.equal(G.sjekk({ nye: [{ tittel: 'Les', liste: 'Ukjent' }] }, k('tolk')).nye[0].liste, null)
  assert.deepEqual(G.sjekk({ svar: 'Svar', kilder: ['x', 'a1', 'a1'] }, k('spor')).kilder, ['a1'])
  assert.deepEqual(G.sjekk({ rekkefolge: ['a1', 'x'], endringer: [{ ref: 'x', dag: '2026-12-27', grunn: 'g' }] }, k('planlegg')).endringer, [])
  for (const x of [null, {}, { nye: [] }, { nye: [{ tittel: ' ' }] }, { nye: [{ tittel: 'X', minutt: 10 }] }, { nye: [{ tittel: 'X', prioritet: 9 }] }, { nye: [{ tittel: 'X', dag: '2026-02-29' }] }, { nye: Array(21).fill({ tittel: 'X' }) }]) feil('tolk', x)
  feil('tolk', { nye: [{ tittel: 'X', dag: '2027-03-28', minutt: 150 }] })
  feil('del_opp', { nye: [{ tittel: 'X', deler: ['a'] }] })
  feil('spor', { svar: 'X', kilder: ['finnes-ikke'] })
  feil('planlegg', { endringer: [{ ref: 'a1', dag: '2026-12-27', grunn: '' }] })
  assert.equal(G.sjekk({ nye: [{ tittel: 'X', deler: ['a', 'b', 'c'] }] }, k('del_opp')).nye[0].deler.length, 3)
})
async function* strom(...d) { for (const x of d) yield typeof x === 'string' ? new TextEncoder().encode(x) : x }
test('NDJSON leses i biter, også midt i et tegn', async () => {
  const b = new TextEncoder().encode('{"type":"start"}\n{"type":"arbeid","tegn":12}\n{"type":"svar","svar":{"svar":"Blåbær 🫐","kilder":["a1"]}}\n')
  const biter = [...b].map((x) => Uint8Array.of(x)), sett = []
  assert.equal((await G.lesStrom(strom(...biter), k('spor'), (n) => sett.push(n))).svar, 'Blåbær 🫐')
  assert.deepEqual(sett, [12])
  await assert.rejects(G.lesStrom(strom('{"type":"start"}\n'), k('spor')), (e) => e.kode === 'nett')
  await assert.rejects(G.lesStrom(strom('{"type":"feil","kode":"opptatt","tekst":"Vent"}'), k('spor')), (e) => e.kode === 'opptatt' && e.message === G.KODE.opptatt)
  await assert.rejects(G.lesStrom(strom('<html>'), k('spor')), (e) => e.kode === 'svar')
})
test('Oppgaver som er endret mens Glimt jobbet, flyttes ikke', () => {
  const ider = new Map([['a1', 'oppgave-1'], ['a2', 'oppgave-2']])
  const naa = M.utfor(l, [{ kind: 'task', id: 'oppgave-1', set: { time: '11:00' } }]).lager
  const r = G.flyttEndringer(naa, l, [{ ref: 'a1', dag: '2026-12-27', minutt: 60, grunn: 'g' }, { ref: 'a2', dag: '2026-12-28', minutt: null, grunn: 'g' }], ider)
  assert.equal(r.utdatert, 1)
  assert.deepEqual(r.endringer.map((e) => [e.id, e.set.due, e.set.time]), [['oppgave-2', '2026-12-28', null]])
})
test('Ny kontroll venter 30 s og dobler til 5 minutter', () => assert.deepEqual([0, 1, 2, 3, 4, 9].map(G.pause), [30000, 60000, 120000, 240000, 300000, 300000]))
test('De 30 norske fasitsetningene', () => {
  const fasit = `ring mamma i morgen kl. 18|Ring mamma|2026-12-27|18:00
kjøp melk|Kjøp melk||
hent pakken i dag|Hent pakken|2026-12-26|
send rapport i overmorgen|Send rapport|2026-12-28|
bestill time på mandag|Bestill time|2026-12-28|
avtal møte tirsdag klokka 9|Avtal møte|2026-12-29|09:00
les i kveld|Les|2026-12-26|19:00
gå tur i morgen tidlig|Gå tur|2026-12-27|08:00
sjekk ovnen om 20 minutter|Sjekk ovnen|2026-12-26|14:50
ring tannlegen om en time|Ring tannlegen|2026-12-26|15:30
ta pause om to timer|Ta pause|2026-12-26|16:30
hent bil om tre dager|Hent bil|2026-12-29|
skriv brev om en uke|Skriv brev|2027-01-02|
betal husleie 1. januar|Betal husleie|2027-01-01|
rens filter 31. desember|Rens filter|2026-12-31|
kjøp blomster i dag klokken 16:45|Kjøp blomster|2026-12-26|16:45
luft hunden i morgen kl 07.30|Luft hunden|2026-12-27|07:30
sjekk post neste uke|Sjekk post|2026-12-28|
pakk koffert søndag|Pakk koffert|2026-12-27|
les bok i morgen kl. 21|Les bok|2026-12-27|21:00
skriv kort|Skriv kort||
bestill billetter fredag|Bestill billetter|2027-01-01|
vask klær onsdag|Vask klær|2026-12-30|
bestill mat torsdag kl. 12|Bestill mat|2026-12-31|12:00
husk pass|Husk pass||
lever nøkler om fire dager|Lever nøkler|2026-12-30|
sjekk været i morgen|Sjekk været|2026-12-27|
ring pappa i dag kl. 20|Ring pappa|2026-12-26|20:00
send kvittering 30. desember|Send kvittering|2026-12-30|
fyll vannflasken om 5 minutter|Fyll vannflasken|2026-12-26|14:35`.split('\n')
  assert.equal(fasit.length, 30)
  for (const rad of fasit) {
    const [tekst, tittel, dag, tid] = rad.split('|'), r = tolk(tekst, { idag: '2026-12-26', minutt: 870 })
    assert.deepEqual([r.tittel, r.dag ?? '', r.minutt === null ? '' : M.klokke(r.minutt)], [tittel, dag, tid], tekst)
  }
})
