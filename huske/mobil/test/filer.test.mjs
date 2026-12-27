// Lagringen på telefonen. Den ekte filer.ts kjøres mot et filsystem der write() og move() blir ferdige senere, slik expo-file-system gjør det.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { migrerFiler, filnavn, MERKE } from '../migrer.ts'

function telefon(innhold = {}) {
  const disk = new Map(Object.entries(innhold))
  class File {
    constructor(a, navn) { this.navn = navn ?? a }
    get uri() { return this.navn }
    get exists() { return disk.has(this.navn) }
    textSync() { if (!this.exists) throw Error('Finnes ikke'); return disk.get(this.navn) }
    writeSync(t) { disk.set(this.navn, t) }
    async write(t) { await null; this.writeSync(t) }
    delete() { if (!disk.delete(this.navn)) throw Error('Finnes ikke') }
    moveSync(til) { if (til.exists) throw Error('Finnes fra før'); disk.set(til.navn, this.textSync()); disk.delete(this.navn); this.navn = til.navn }
    async move(til) { await null; this.moveSync(til) }
  }
  const js = ts.transpileModule(readFileSync(new URL('../filer.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const ut = {}
  new Function('require', 'exports', js)(() => ({ File, Paths: { document: '/' } }), ut)
  return { disk, ...ut }
}
test('En lagring er ferdig med en gang, og forrige utgave beholdes', () => {
  const { disk, filer, lesForrige } = telefon()
  for (const x of ['1', '2', '3']) { filer.skriv('a.json', x); assert.equal(filer.les('a.json'), x) }
  assert.equal(lesForrige('a.json'), '2')
  assert.deepEqual([...disk.keys()].sort(), ['a.forrige.json', 'a.json'])
})
test('Oppgavene fra Huske 5 er flyttet før appen viser dem, også etter et avbrudd', () => {
  const plan = JSON.stringify({ lists: [{ id: '1', name: 'Hjemme', color: '#91D9B6', icon: 'home' }], tasks: [{ id: 't1', title: 'Melk', note: '', day: '2026-12-27', time: '12:00', list: '1', done: false, flag: false, alert: false }] })
  for (const rest of [{}, { 'lager-gjest.json.ny': 'halv' }]) {
    const { disk, filer } = telefon({ 'plan.json': plan, ...rest })
    assert.equal(migrerFiler(filer), 'flyttet')
    assert.equal(JSON.parse(filer.les(filnavn())).task[0].title, 'Melk')
    assert.ok(disk.has(MERKE) && disk.get('plan.json') === plan && ![...disk.keys()].some((k) => k.endsWith('.ny')))
  }
})
