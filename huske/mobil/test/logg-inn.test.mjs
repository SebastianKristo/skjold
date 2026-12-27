// Innloggingen fra knappen «Logg inn med Skjold», mot en etterlignet Skjold OS og en etterlignet Skjold Cloud.
// Den ekte koden i innlogging.ts og account.ts kjøres. Bare telefonens egne moduler er byttet ut.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as cloud from '../cloud.ts'
import * as calendar from '../calendar.ts'
import * as plassholder from '../innloggingPlassholder.ts'
import * as kontrakt from '../innloggingKontrakt.ts'
import * as tekster from '../innloggingTekster.ts'
import * as soknad from '../soknad.ts'

const DOMENE = 'eksempel.no', OS = 'https://eksempel.no', HUSKE = 'https://huske.eksempel.no', SKM = 'skm_' + 'a'.repeat(64)
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } })

/** `server` svarer på alt. `vindu` er det brukeren gjør i systemnettleseren. */
function telefon({ server, vindu, domene = DOMENE, lagret = {}, laas = false }) {
  const store = new Map(Object.entries(lagret)), kall = [], vinduer = []
  const svar = async (url, o = {}) => {
    const u = new URL(url), x = { sti: u.origin + u.pathname, metode: o.method ?? 'GET', auth: o.headers?.Authorization, body: o.body && JSON.parse(o.body), redirect: o.redirect }
    kall.push(x)
    return server(x)
  }
  const moduler = {
    'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active' }, Linking: { openURL: async (u) => vinduer.push(u) } },
    'expo-secure-store': {
      setItemAsync: async (k, v) => { if (laas && k === 'huske.konto') throw Error('låst'); store.set(k, v) }, getItemAsync: async (k) => store.get(k) ?? null, deleteItemAsync: async (k) => { store.delete(k) },
    },
    'expo-crypto': { randomUUID, CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, CryptoEncoding: { BASE64: 'base64' }, digestStringAsync: async (a, s) => Buffer.from(await webcrypto.subtle.digest(a, Buffer.from(s))).toString('base64') },
    'expo-web-browser': { openAuthSessionAsync: async (url, retur) => { vinduer.push(url); return vindu(new URL(url), new URL(retur)) } },
    './cloud': cloud, './calendar': calendar, './innloggingPlassholder': plassholder, './innloggingKontrakt': kontrakt, './innloggingTekster': tekster, './soknad': soknad,
    './domeneLager': { egetDomene: async () => domene, skjoldAdresse: async () => { if (!domene) throw Error('Mangler domene'); return plassholder.skjoldCloud(domene) } },
  }
  const last = (fil) => {
    const js = ts.transpileModule(readFileSync(new URL('../' + fil, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    const ut = {}
    // Ventingen mellom hvert spørsmål hoppes over.
    new Function('require', 'exports', 'fetch', 'setTimeout', js)((n) => { assert.ok(moduler[n], n); return moduler[n] }, ut, svar, (f, ms) => (ms === 1800 ? setImmediate(f) : setTimeout(f, ms)))
    return ut
  }
  const konto = (moduler['./account'] = last('account.ts')), lag = last('innlogging.ts')
  const medFetch = async (f) => { const ekte = globalThis.fetch; globalThis.fetch = svar; try { return await f() } finally { globalThis.fetch = ekte } }
  return {
    store, kall, vinduer, konto,
    /** Det samme som skjermen gjør når hovedknappen trykkes. */
    trykk: (sist, { visKode = async () => true, signal = new AbortController().signal } = {}) => medFetch(async () => {
      const r = await lag.loggInn(signal, visKode, sist?.os)
      if (r !== 'cloud') return r
      return konto.connect('huske', sist?.origin, undefined, undefined, 'cloud').then(() => 'cloud-ok', (e) => (e instanceof cloud.DiscoveryError ? e.message : kontrakt.utfall(e)))
    }),
    lagret: () => konto.restore('huske'), loggUt: (c) => medFetch(() => lag.loggUt(c, 'huske')), lesVei: () => lag.lesVei(DOMENE),
  }
}
function skjoldOS({ start, claim, vent = 2 } = {}) {
  let n = 0
  return (k) => {
    if (k.sti === OS + '/api/pair-start') return start ? start() : json({ ref: 'b'.repeat(32), proof: 'c'.repeat(64), code: '123456', trust: null })
    if (k.sti === OS + '/api/pair-claim') return ++n <= vent ? json({}, 202) : claim ? claim() : json({ app: 'huske', token: SKM, addresses: { local: '', external: HUSKE } })
    if (k.sti === HUSKE + '/api/me') return json({ id: 7, name: 'Kari Eksempel' })
    if (k.sti === OS + '/session/huske' && k.metode === 'DELETE') return json({ ok: true })
    if (k.sti === HUSKE + '/finans/api/auth/logout') return json({ ok: true })
    return json({}, 404)
  }
}
const nettside = () => new Response('<!doctype html><title>Velkommen</title>', { status: 200 })
const skjoldCloud = ({ start = () => json({}, 404), bytte = () => json({ token: 'hk_test', user: { id: 7 } }) } = {}) => (k) => {
  if (k.sti === OS + '/api/pair-start') return start()
  if (k.sti === HUSKE + '/api/discovery') return json({ app: 'huske', skjoldInnlogging: true })
  if (k.sti === HUSKE + '/api/auth/token') return bytte(k)
  if (k.sti === HUSKE + '/finans/api/auth/logout') return json({ ok: true })
  return json({}, 404)
}
const godkjenn = (u, retur) => {
  retur.searchParams.set('state', u.searchParams.get('state'))
  if (u.pathname === '/finn-tjeneste') retur.searchParams.set('server', HUSKE)
  else retur.searchParams.set('code', 'kode')
  return { type: 'success', url: retur.href }
}
const nekt = (u, retur) => { if (u.pathname === '/finn-tjeneste') return godkjenn(u, retur); retur.searchParams.set('state', u.searchParams.get('state')); retur.searchParams.set('error', 'access_denied'); return { type: 'success', url: retur.href } }

test('Skjold OS: koden vises, godkjennes, og tilgangen lagres med veien', async () => {
  const t = telefon({ server: skjoldOS(), vindu: () => assert.fail('Cloud skal ikke åpnes') })
  let vist
  assert.equal(await t.trykk(undefined, { visKode: async (kode, vert) => { vist = [kode, vert]; return true } }), 'ok')
  assert.deepEqual(vist, ['123456', DOMENE])
  assert.deepEqual(t.vinduer, [OS + '/mobil/Huske#pair-' + 'b'.repeat(32)])
  assert.deepEqual(t.kall[0].body, { app: 'huske' })
  assert.deepEqual(await t.lagret(), { origin: HUSKE, token: SKM, account: '7', os: OS, vei: 'os' })
  assert.equal(await t.lesVei(), 'os')
  // Tilgangen har bare vært hos adressen Skjold OS oppga.
  assert.ok(t.kall.filter((k) => k.auth).every((k) => k.sti.startsWith(HUSKE + '/')))
})
test('Skjold Cloud: samme knapp går videre når domenet ikke er Skjold OS', async () => {
  for (const [navn, start] of [['404', () => json({}, 404)], ['nettside', nettside], ['JSON uten feltene', () => json({ ok: true })], ['omdirigering', () => new Response(null, { status: 302, headers: { Location: 'https://www.eksempel.no/' } })], ['bare lesing', () => json({}, 405)],
    ['fulgt omdirigering', () => Object.defineProperty(json({ ref: 'b'.repeat(32), proof: 'c'.repeat(64), code: '123456' }), 'url', { value: 'https://annen.eksempel.no/' })]]) {
    const t = telefon({ server: skjoldCloud({ start }), vindu: godkjenn })
    assert.equal(await t.trykk(), 'cloud-ok', navn)
    assert.equal(new URL(t.vinduer[0]).origin, 'https://hjem.eksempel.no')
    const u = new URL(t.vinduer[1]), bytte = t.kall.find((k) => k.sti.endsWith('/api/auth/token')).body
    assert.equal(u.searchParams.get('cc'), Buffer.from(await webcrypto.subtle.digest('SHA-256', Buffer.from(bytte.code_verifier))).toString('base64url'))
    assert.ok(u.searchParams.get('state'))
    assert.deepEqual(await t.lagret(), { origin: HUSKE, token: 'hk_test', account: '7', vei: 'cloud' })
    assert.equal(await t.lesVei(), 'cloud')
  }
})
test('Feil fra Skjold OS vises og går aldri videre til Cloud', async () => {
  const nede = () => { throw new TypeError('Network request failed') }
  for (const [start, ventet] of [[() => json({}, 400), 'ingen-tilgang'], [() => json({}, 403), 'ingen-tilgang'], [() => new Response('<html>', { status: 403 }), 'ingen-tilgang'], [() => json({}, 429), 'for-mange-forsok'], [() => json({}, 500), 'serverfeil'],
    [() => new Response('Bad gateway', { status: 502 }), 'serverfeil'], [() => json({}, 401), 'ugyldig-svar'], [nede, 'ingen-kontakt'], [() => json({ ref: 'x', proof: 'y', code: '1' }), 'ugyldig-svar']]) {
    const t = telefon({ server: skjoldOS({ start }), vindu: () => assert.fail('Cloud skal ikke åpnes') })
    assert.equal(await t.trykk(), ventet)
    assert.equal(t.vinduer.length, 0)
    assert.equal(await t.lagret(), null)
    assert.equal(await t.lesVei(), null)
  }
})
test('Paringen: avslått, utløpt, avbrutt, ugyldig svar, uten adresse og låst telefon', async () => {
  const gir = (claim) => telefon({ server: skjoldOS({ claim }) }).trykk()
  assert.equal(await gir(() => json({}, 404)), 'avslatt')
  assert.equal(await gir(() => json({}, 401)), 'utlopt')
  assert.equal(await gir(() => json({}, 429)), 'for-mange-forsok')
  assert.equal(await gir(() => json({}, 503)), 'serverfeil')
  assert.equal(await gir(() => json({ app: 'huske', token: 'feil' })), 'ugyldig-svar')
  assert.equal(await gir(() => json({ app: 'huske', token: SKM, addresses: { local: '', external: '' } })), 'ingen-tjeneste')
  assert.equal(await telefon({ server: skjoldOS(), laas: true }).trykk(), 'lagring-feilet')
  assert.equal(await telefon({ server: skjoldOS() }).trykk(undefined, { visKode: async () => false }), 'avbrutt')
  const stopp = new AbortController(), t = telefon({ server: skjoldOS({ vent: 1e9 }) })
  const venter = t.trykk(undefined, { signal: stopp.signal }); setTimeout(() => stopp.abort(), 30)
  assert.equal(await venter, 'avbrutt')
  assert.equal(await t.lagret(), null)
  assert.equal(await telefon({ server: skjoldOS(), domene: null }).trykk(), 'ugyldig-adresse')
  // Tiden telles av appen, også når serveren bare svarer «venter».
  const ekte = Date.now; let nu = ekte()
  const lang = telefon({ server: (k) => { if (k.sti.endsWith('pair-claim')) nu += 100000; return skjoldOS({ vent: 1e9 })(k) } })
  Date.now = () => nu
  try { assert.equal(await lang.trykk(), 'utlopt') } finally { Date.now = ekte }
})
test('Et kort nettbrudd mens brukeren godkjenner, stopper ikke paringen', async () => {
  let n = 0; const os = skjoldOS()
  assert.equal(await telefon({ server: (k) => { if (k.sti.endsWith('pair-claim') && ++n < 3) throw new TypeError('Network request failed'); return os(k) } }).trykk(), 'ok')
  assert.equal(await telefon({ server: (k) => { if (k.sti.endsWith('pair-claim')) throw new TypeError('Network request failed'); return os(k) } }).trykk(), 'ingen-kontakt')
})
test('Cloud: lukket vindu er stille, resten har hver sin beskjed', async () => {
  const M = tekster.MELDING, gir = (vindu, bytte) => telefon({ server: skjoldCloud({ bytte }), vindu }).trykk()
  assert.equal(await gir(() => ({ type: 'cancel' })), 'avbrutt')
  assert.equal(await gir(nekt), 'avslatt')
  assert.equal(await gir(godkjenn, () => json({}, 400)), M.utlopt)
  assert.equal(await gir(godkjenn, () => json({}, 429)), 'for-mange-forsok')
  assert.equal(await gir(godkjenn, () => { throw new TypeError('Network request failed') }), M['ingen-kontakt'])
})
test('Velkommen tilbake går samme vei som sist', async () => {
  const os = telefon({ server: skjoldOS(), vindu: () => assert.fail('Cloud skal ikke åpnes'), domene: 'annet.no' })
  assert.equal(await os.trykk({ navn: 'Kari', origin: HUSKE, vei: 'os', os: OS }), 'ok')
  assert.ok(os.kall[0].sti.startsWith(OS))
  // Er Skjold OS borte fra adressen, sendes ikke kontoen til Cloud.
  assert.equal(await telefon({ server: skjoldCloud(), vindu: () => assert.fail('Cloud skal ikke åpnes') }).trykk({ origin: HUSKE, vei: 'os', os: OS }), 'ugyldig-svar')
  const sky = telefon({ server: skjoldCloud(), vindu: godkjenn })
  assert.equal(await sky.trykk({ navn: 'Kari', origin: HUSKE }), 'cloud-ok')
  assert.equal(sky.vinduer.length, 1)
  assert.equal(new URL(sky.vinduer[0]).origin, HUSKE)
})
test('Utlogging sletter lokalt og trekker tilbake på serveren, også for eldre innlogginger uten vei', async () => {
  const uttrekk = (t) => t.kall.map((k) => k.metode + ' ' + k.sti).sort()
  const egen = 'POST ' + HUSKE + '/finans/api/auth/logout', trekk = 'DELETE ' + OS + '/session/huske'
  for (const [konto, vei, ventet] of [
    [{ origin: HUSKE, token: SKM, account: '7', os: OS, vei: 'os' }, 'os', [trekk, egen]], [{ origin: HUSKE, token: SKM, account: '7', os: OS }, 'os', [trekk, egen]],
    [{ origin: OS + ':18383', token: SKM, account: '7' }, 'os', [trekk, 'POST ' + OS + ':18383/finans/api/auth/logout']],
    [{ origin: HUSKE, token: 'hk_gammel', account: '7' }, 'cloud', [egen]], [{ origin: HUSKE, token: 'hk_ny', account: '7', vei: 'egen' }, 'egen', [egen]],
  ]) {
    for (const nede of [false, true]) {
      const os = skjoldOS(), t = telefon({ lagret: { 'huske.konto': JSON.stringify(konto) }, server: (k) => { if (nede) throw new TypeError('Network request failed'); return k.sti.includes(':18383') ? json({ ok: true }) : os(k) } })
      const c = await t.lagret()
      assert.deepEqual(c, { ...konto, vei })
      assert.equal(await t.loggUt(c), !nede)
      assert.equal(await t.lagret(), null)
      assert.deepEqual(uttrekk(t), ventet.sort())
      assert.ok(t.kall.every((k) => k.auth === 'Bearer ' + konto.token))
    }
  }
})

const MERKE = { pin: 'sha256:' + 'e'.repeat(64), short: 'EEEE EEEE EEEE EEEE EEEE', issuer: '/skjold-ca.crt' }
/** Skjold OS på sky.<domenet>. `skrevet` er svaret fra domenet slik brukeren skrev det. */
const paaSky = ({ skrevet, merke = () => json(MERKE), start }) => {
  const os = skjoldOS({ start })
  return (k) => {
    if (k.sti.startsWith(OS + '/')) return skrevet()
    if (k.sti === 'https://sky.eksempel.no/api/trust') return merke()
    if (k.sti.startsWith('https://hjem.')) return json({}, 404)
    return os({ ...k, sti: k.sti.replace('https://sky.', 'https://') })
  }
}
const borte = () => { throw new TypeError('Network request failed') }
test('Skjold OS på «sky.» finnes når domenet slik det er skrevet, ikke er Skjold OS', async () => {
  for (const [navn, skrevet] of [['uten kontakt', borte], ['nettside', nettside], ['404', () => json({}, 404)], ['405', () => json({}, 405)], ['403 fra vertens nettsted', () => json({}, 403)], ['502', () => json({}, 502)]]) {
    const t = telefon({ server: paaSky({ skrevet }), vindu: () => assert.fail('Cloud skal ikke åpnes') })
    let vist
    assert.equal(await t.trykk(undefined, { visKode: async (_, vert) => { vist = vert; return true } }), 'ok', navn)
    assert.equal(vist, 'sky.eksempel.no')
    assert.deepEqual(t.vinduer, ['https://sky.eksempel.no/mobil/Huske#pair-' + 'b'.repeat(32)])
    const c = await t.lagret()
    assert.deepEqual(c, { origin: HUSKE, token: SKM, account: '7', os: 'https://sky.eksempel.no', vei: 'os' })
    // Utloggingen går dit tilgangen kom fra, og domenet uten «sky.» får den aldri.
    assert.equal(await t.loggUt(c), true)
    assert.ok(t.kall.some((k) => k.metode === 'DELETE' && k.sti === 'https://sky.eksempel.no/session/huske'))
    assert.ok(t.kall.filter((k) => k.auth).every((k) => !k.sti.startsWith(OS + '/')))
  }
})
test('Er «sky.» ikke Skjold OS, gjelder svaret fra domenet, og en feil på «sky.» vises', async () => {
  const gir = (o) => telefon({ server: paaSky(o), vindu: () => ({ type: 'cancel' }) }).trykk()
  const usant = [() => json({}, 404), nettside, () => json({ ok: true }), () => json({ ...MERKE, pin: 'x' }), borte, () => new Response(null, { status: 302 })]
  for (const merke of usant) {
    assert.equal(await gir({ skrevet: borte, merke }), 'ingen-kontakt')
    assert.equal(await gir({ skrevet: nettside, merke }), 'avbrutt', 'Skjold Cloud åpnes som før')
  }
  assert.equal(await gir({ skrevet: nettside, merke: () => json({}, 502) }), 'serverfeil')
  assert.equal(await gir({ skrevet: nettside, merke: () => json({}, 429) }), 'for-mange-forsok')
  assert.equal(await gir({ skrevet: nettside, start: () => json({}, 403) }), 'ingen-tilgang')
  assert.equal(await gir({ skrevet: nettside, start: () => json({}, 404) }), 'ugyldig-svar')
  assert.equal(await gir({ skrevet: borte, merke: () => json(null) }), 'ok')
})
test('Svarer domenet selv som Skjold OS, spørres ikke «sky.», og «sky.» settes ikke foran to ganger', async () => {
  const t = telefon({ server: skjoldOS() })
  assert.equal(await t.trykk(), 'ok')
  assert.ok(t.kall.every((k) => !k.sti.includes('sky.')))
  const u = telefon({ server: borte, domene: 'sky.eksempel.no' })
  assert.equal(await u.trykk(), 'ingen-kontakt')
  assert.deepEqual(u.kall.map((k) => k.sti), ['https://sky.eksempel.no/api/pair-start'])
})
