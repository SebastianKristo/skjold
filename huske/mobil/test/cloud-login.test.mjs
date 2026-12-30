import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as cloud from '../cloud.ts'
import { server } from '../calendar.ts'

import * as plassholder from '../innloggingPlassholder.ts'
import * as kontrakt from '../innloggingKontrakt.ts'
import * as tekster from '../innloggingTekster.ts'
// Bruk ekte mobilflyt med testdobler for de native modulene og Skjoldlab.
function harness(cancel = false, info = { app: 'huske', skjoldInnlogging: true }, os = 'android') {
  const store = new Map()
  const screens = []
  const calls = []
  const modules = {
    'react-native': { Platform: { OS: os } },
    './cloud': cloud,
    './domeneLager': { skjoldAdresse: async () => 'https://hjem.example.org' },
    './innloggingPlassholder': plassholder,
    './innloggingKontrakt': kontrakt,
    './innloggingTekster': tekster,
    'expo-secure-store': {
      setItemAsync: async (k, v) => store.set(k, v),
      getItemAsync: async (k) => store.get(k),
      deleteItemAsync: async (k) => store.delete(k),
    },
    'expo-crypto': {
      randomUUID,
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
      CryptoEncoding: { BASE64: 'base64' },
      digestStringAsync: async (a, s) =>
        Buffer.from(await webcrypto.subtle.digest(a, Buffer.from(s))).toString('base64'),
    },
    'expo-web-browser': {
      openAuthSessionAsync: async (url, redirect, options) => {
        assert.equal(options?.preferEphemeralSession === true, os === 'ios')
        const u = new URL(url)
        screens.push(u)
        if (cancel) return { type: 'cancel' }
        const back = new URL(redirect)
        back.searchParams.set('state', u.searchParams.get('state'))
        if (redirect === cloud.callback) back.searchParams.set('server', 'https://' + u.searchParams.get('tjeneste') + '.example.org')
        else back.searchParams.set('code', 'sample')
        return { type: 'success', url: back.href }
      },
    },
    './calendar': {
      server,
      request: async (c, path, payload) => {
        calls.push({ origin: c.origin, path, payload })
        if (path === '/api/discovery') return info
        return { token: 'test-only', user: { id: 42 } }
      },
    },
  }
  const source = readFileSync(new URL('../account.ts', import.meta.url), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const api = {}
  new Function('require', 'exports', js)((name) => modules[name], api)
  return { api, screens, calls, store }
}
test('Cloud setter opp Kalender med PKCE og gjenoppretter samme konto', async () => {
  const { api, screens, calls, store } = harness()
  const c = await api.connect('lab')
  assert.equal(screens.length, 2)
  assert.equal(screens[0].origin, 'https://hjem.example.org')
  assert.equal(screens[0].pathname, '/finn-tjeneste')
  assert.equal(screens[1].origin, 'https://lab.example.org')
  assert.equal(screens[1].pathname, '/api/auth/skjold/start')
  assert.notEqual(screens[0].searchParams.get('state'), screens[1].searchParams.get('state'))
  const digest = await webcrypto.subtle.digest('SHA-256', Buffer.from(calls[0].payload.code_verifier))
  assert.equal(screens[1].searchParams.get('cc'), Buffer.from(digest).toString('base64url'))
  assert.equal(calls[0].path, '/api/auth/token')
  assert.equal(c.account, '42')
  assert.deepEqual(await api.restore('lab'), c)
  await api.disconnect(c, 'lab')
  assert.equal(store.size, 0)
})
test('Avbryt oppretter ingen økt og manuell adresse hopper over Cloud-oppslag', async () => {
  const { api, calls, store } = harness(true)
  await assert.rejects(api.connect('lab'))
  assert.equal(store.size + calls.length, 0)
  const manual = harness()
  await manual.api.connect('lab', 'lab.example.org')
  assert.equal(manual.screens.length, 1)
  assert.equal(manual.screens[0].origin, 'https://lab.example.org')
})

test('Huske finner egen server uten Lab og holder kalenderøkten separat', async () => {
  const { api, screens, calls } = harness()
  const c = await api.connect('huske')
  assert.equal(screens[0].searchParams.get('tjeneste'), 'huske')
  assert.equal(screens[1].origin, 'https://huske.example.org')
  assert.deepEqual(calls.map(x => x.path), ['/api/discovery', '/api/auth/token'])
  assert.ok(calls.every(x => x.origin === c.origin))
  assert.equal(await api.restore('lab'), null)
  const calendar = await api.connect('lab')
  assert.deepEqual(await api.restore('huske'), c)
  await api.disconnect(c, 'huske')
  assert.equal(await api.restore('huske'), null)
  assert.deepEqual(await api.restore('lab'), calendar)
})
test('Stopper før innlogging på feil server eller uten Skjold Cloud', async () => {
  for (const app of ['lab', 'huske']) {
    const { api, screens, store } = harness(false, {app, skjoldInnlogging: app === 'lab'})
    await assert.rejects(api.connect('huske', 'server.example.org'), cloud.DiscoveryError)
    assert.equal(screens.length + store.size, 0)
  }
})

test('iOS bruker privat økt og passkey, men beholder valgte alternativer', async () => {
  const { api, screens } = harness(false, undefined, 'ios')
  await api.connect('huske')
  assert.equal(screens[0].origin, 'https://hjem.example.org')
  assert.equal(screens[0].searchParams.get('login_hint'), 'passkey')
  assert.equal(screens[1].searchParams.get('passkey'), '1')
  assert.equal(screens[1].searchParams.get('metode'), 'passkey')
  for (const metode of ['passord', 'qr', 'reset']) {
    await api.connect('huske', 'https://huske.example.org', undefined, metode)
    assert.equal(screens.at(-1).searchParams.get('metode'), metode)
    assert.equal(screens.at(-1).searchParams.has('passkey'), false)
  }
})
