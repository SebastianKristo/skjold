// Skjold-domenet i appen og i lageret Skjold-appene deler (SKJOLD-DOMENE-23). Den ekte domeneLager.ts kjøres.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as domene from '../domene.ts'
import * as plassholder from '../innloggingPlassholder.ts'

const KEY = domene.NOKKEL, GRUPPE = 'TEAM.no.kristo.skjold.installasjon'
const js = ts.transpileModule(readFileSync(new URL('../domeneLager.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

/** En enhet der `delt.verdi` er det de andre appene ser. Hver start() er appen åpnet på nytt. */
function enhet(OS, { delt = '', eget, lesDelt, skrivDelt, leggInn, egetLaast = false } = {}) {
  const d = { verdi: delt, skrevet: [] }, store = new Map()
  const EGEN = OS === 'android' ? KEY : 'huske.domene'
  if (eget) store.set(EGEN, eget)
  const les = lesDelt ?? (async () => d.verdi)
  const skriv = async (v) => { if (skrivDelt) return skrivDelt(v); d.verdi = v; d.skrevet.push(v); return true }
  const moduler = {
    'expo-constants': { default: { expoConfig: { extra: { domeneGruppe: GRUPPE } } }, __esModule: true },
    'react-native': { Platform: { OS }, NativeModules: { SkjoldPasskey: { lesDomene: les, lagreDomene: skriv, ...(leggInn && { leggInnDomene: leggInn }) } } },
    'expo-secure-store': {
      getItemAsync: async (k, o) => { if (o.accessGroup) { assert.deepEqual([OS, k, o.accessGroup], ['ios', KEY, GRUPPE]); return (await les()) || null } return store.get(k) ?? null },
      setItemAsync: async (k, v, o) => { if (o.accessGroup) { assert.deepEqual([OS, k, o.accessGroup], ['ios', KEY, GRUPPE]); if (!(await skriv(v))) throw Error('nei'); return } if (egetLaast) throw Error('låst'); store.set(k, v) },
    },
    './domene': domene, './innloggingPlassholder': plassholder,
  }
  return { d, eget: () => store.get(EGEN), store, start() {
    const ut = {}
    // Tidsgrensen kortes ned, så testen slipper å vente i to sekunder.
    new Function('require', 'exports', 'setTimeout', js)((n) => { assert.ok(moduler[n], n); return moduler[n] }, ut, (f, ms) => { assert.equal(ms, 2000); return setTimeout(f, 20) })
    return ut
  } }
}
const aldri = () => new Promise(() => {})

for (const OS of ['android', 'ios']) {
  test(OS + ': domenet finnes i en annen app', async () => {
    const e = enhet(OS, { delt: 'eksempel.no' }), a = e.start()
    assert.equal(a.kjentDomene(), undefined)
    assert.equal(await a.lesDomene(), 'eksempel.no')
    assert.equal(a.kjentDomene(), 'eksempel.no')
    assert.equal(e.eget(), 'eksempel.no')
    assert.deepEqual(e.d.skrevet, [])
  })
  test(OS + ': ingen app har det, og det skrives én gang', async () => {
    const e = enhet(OS), a = e.start()
    assert.equal(await a.lesDomene(), null)
    assert.deepEqual(await a.lagreDomene(' HTTPS://Eksempel.no/ '), { domene: 'eksempel.no' })
    assert.equal(e.d.verdi, 'eksempel.no')
    assert.equal(e.eget(), 'eksempel.no')
    assert.equal(await e.start().lesDomene(), 'eksempel.no')
  })
  test(OS + ': tomt delt lager får appens domene, også når brukeren er logget inn', async () => {
    const e = enhet(OS, { eget: 'eksempel.no' })
    assert.equal(await e.start().lesDomene(), 'eksempel.no')
    assert.deepEqual(e.d.skrevet, ['eksempel.no'])
    const f = enhet(OS, { eget: 'eksempel.no' })
    await f.start().delDomene()
    assert.deepEqual(f.d.skrevet, ['eksempel.no'])
  })
  test(OS + ': et bytte i en annen app gjelder først ved neste innlogging', async () => {
    const e = enhet(OS, { eget: 'eksempel.no', delt: 'ny.eksempel.no' }), a = e.start()
    // Innlogget: egen verdi beholdes, og den andres røres ikke.
    await a.delDomene()
    assert.equal(await a.egetDomene(), 'eksempel.no')
    assert.equal(await a.skjoldAdresse(), plassholder.skjoldCloud('eksempel.no'))
    assert.deepEqual([e.d.verdi, e.eget()], ['ny.eksempel.no', 'eksempel.no'])
    assert.equal(await a.lesDomene(() => false), 'eksempel.no', 'innlogging pågår')
    assert.equal(e.eget(), 'eksempel.no')
    assert.equal(await a.lesDomene(), 'ny.eksempel.no')
    assert.equal(await a.egetDomene(), 'ny.eksempel.no')
  })
  test(OS + ': bytte i appen går til begge', async () => {
    const e = enhet(OS, { eget: 'eksempel.no', delt: 'eksempel.no' }), a = e.start()
    await a.lesDomene()
    await a.lagreDomene('ny.eksempel.no')
    assert.deepEqual([e.d.verdi, e.eget(), a.kjentDomene()], ['ny.eksempel.no', 'ny.eksempel.no', 'ny.eksempel.no'])
  })
  test(OS + ': ugyldig delt verdi overses', async () => {
    for (const delt of ['tull', '192.168.1.20', 'eksempel.no:8443', 'https://eksempel.no/sti']) {
      const e = enhet(OS, { delt })
      assert.equal(await e.start().lesDomene(), null, delt)
      assert.deepEqual(e.d.skrevet, [])
    }
  })
  test(OS + ': port og IP deles ikke', async () => {
    const e = enhet(OS, { delt: 'eksempel.no' }), a = e.start()
    for (const v of ['192.168.1.20', 'eksempel.no:8443', '', 'eksempel']) assert.deepEqual(await a.lagreDomene(v), { feil: 'ugyldig-adresse' })
    assert.deepEqual([e.d.verdi, e.d.skrevet.length], ['eksempel.no', 0])
  })
  test(OS + ': lager som ikke svarer eller feiler, er ukjent og ikke tomt', async () => {
    for (const lesDelt of [aldri, async () => { throw Error('låst') }]) {
      const e = enhet(OS, { eget: 'eksempel.no', lesDelt })
      assert.equal(await e.start().lesDomene(), 'eksempel.no')
      await e.start().delDomene()
      assert.deepEqual(e.d.skrevet, [])
      assert.equal(await enhet(OS, { lesDelt }).start().lesDomene(), null)
    }
  })
  test(OS + ': feilet deling stopper ikke brukeren, og den gamle verdien vinner ikke', async () => {
    let nede = true
    const e = enhet(OS, { delt: 'gammel.eksempel.no', skrivDelt: (v) => (nede ? false : ((e.d.verdi = v), true)) }), a = e.start()
    assert.deepEqual(await a.lagreDomene('eksempel.no'), { domene: 'eksempel.no' })
    assert.equal(await a.lesDomene(), 'eksempel.no')
    nede = false
    assert.equal(await a.lesDomene(), 'eksempel.no')
    assert.equal(e.d.verdi, 'eksempel.no')
    const f = enhet(OS, { egetLaast: true, skrivDelt: aldri })
    assert.deepEqual(await f.start().lagreDomene('eksempel.no'), { feil: 'lagring-feilet' })
  })
  test(OS + ': en lesing som er i gang når brukeren lagrer, legger ikke den gamle tilbake', async () => {
    let svar
    const e = enhet(OS, { lesDelt: () => new Promise((r) => (svar = r)) }), a = e.start(), lesing = a.lesDomene()
    while (!svar) await new Promise(setImmediate)
    await a.lagreDomene('ny.eksempel.no')
    svar('gammel.eksempel.no')
    assert.equal(await lesing, 'ny.eksempel.no')
    assert.equal(e.eget(), 'ny.eksempel.no')
  })
}
test('android uten den nye modulen, for eksempel en eldre bygging, spør som vanlig', async () => {
  const e = enhet('android', { lesDelt: () => { throw TypeError('undefined is not a function') }, skrivDelt: () => { throw TypeError() } }), a = e.start()
  assert.equal(await a.lesDomene(), null)
  assert.deepEqual(await a.lagreDomene('eksempel.no'), { domene: 'eksempel.no' })
})
test('android: et domene appen hadde fra før, legges inn uten å gå foran det brukeren skrev i en annen app', async () => {
  const inn = [], leggInn = async (v) => { inn.push(v); return true }
  const a = enhet('android', { eget: 'eksempel.no', leggInn })
  await a.start().lesDomene(); await a.start().delDomene()
  assert.deepEqual([inn, a.d.skrevet], [['eksempel.no', 'eksempel.no'], []])
  // Det brukeren skriver selv, lagres som før.
  await a.start().lagreDomene('nytt.eksempel.no')
  assert.deepEqual([inn.length, a.d.skrevet], [2, ['nytt.eksempel.no']])
})
