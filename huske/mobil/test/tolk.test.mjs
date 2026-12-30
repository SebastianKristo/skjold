import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tolk } from '../felles/tolk.js'
import { sha256, nesteId } from '../sha.ts'

const les = (sti) => readFileSync(new URL(sti, import.meta.url), 'utf8')
test('Tolkeren er en uendret kopi av den felles', (t) => {
  if (!existsSync(new URL('../../felles/tolk.js', import.meta.url))) return t.skip('Originalen finnes ikke her')
  for (const f of ['tolk.js', 'tolk.d.ts', 'vektorer.json'])
    assert.equal(les('../felles/' + f), les('../../felles/' + f), f + ' er ulik. Kopier den på nytt fra huske/felles.')
})
const data = JSON.parse(les('../felles/vektorer.json'))
const vektorer = Array.isArray(data) ? data : data.vektorer
test('Alle vektorene (' + vektorer.length + ')', () => {
  assert.ok(vektorer.length >= 149)
  for (const v of vektorer) {
    const { merket, valg, ...ventet } = v.ventet
    const r = tolk(v.tekst, v)
    const faktisk = Object.fromEntries(Object.keys(ventet).map((k) => [k, r[k]]))
    assert.deepEqual(faktisk, ventet, v.gruppe + ': ' + v.tekst)
    if (valg) assert.deepEqual(r.valg.map((x) => x.dag), valg, v.tekst)
    if (merket) assert.deepEqual(r.spenn.map((s) => v.tekst.slice(s.fra, s.til)), merket, v.tekst)
  }
})
test('SHA-256 er lik Node sin, også for norske tegn, emoji og lange tekster', () => {
  for (const s of ['', 'abc', 'blåbær 🫐', 'x'.repeat(55), 'x'.repeat(56), 'y'.repeat(300)])
    assert.equal(sha256(s), createHash('sha256').update(s).digest('hex'))
  assert.equal(nesteId('a'), createHash('sha256').update('huske6:a').digest('hex').slice(0, 32))
})
