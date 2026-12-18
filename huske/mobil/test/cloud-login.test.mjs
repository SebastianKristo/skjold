import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as cloud from '../cloud.ts'
import { server } from '../calendar.ts'

// Bruk ekte mobilflyt med testdobler for de native modulene og Skjoldlab.
function harness(cancel = false) {
  const store = new Map()
  const screens = []
  const calls = []
  const modules = {
    './cloud': cloud,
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
      openAuthSessionAsync: async (url, redirect) => {
        const u = new URL(url)
        screens.push(u)
        if (cancel) return { type: 'cancel' }
        const back = new URL(redirect)
        back.searchParams.set('state', u.searchParams.get('state'))
        if (redirect === cloud.callback) back.searchParams.set('server', 'https://lab.example.org')
        else back.searchParams.set('code', 'sample')
        return { type: 'success', url: back.href }
      },
    },
    './calendar': {
      server,
      request: async (c, path, payload) => {
        calls.push({ origin: c.origin, path, payload })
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
  const c = await api.connect()
  assert.equal(screens.length, 2)
  assert.equal(screens[0].pathname, '/finn-tjeneste')
  assert.equal(screens[1].origin, 'https://lab.example.org')
  assert.equal(screens[1].pathname, '/api/auth/skjold/start')
  assert.notEqual(screens[0].searchParams.get('state'), screens[1].searchParams.get('state'))
  const digest = await webcrypto.subtle.digest('SHA-256', Buffer.from(calls[0].payload.code_verifier))
  assert.equal(screens[1].searchParams.get('cc'), Buffer.from(digest).toString('base64url'))
  assert.equal(calls[0].path, '/api/auth/token')
  assert.equal(c.account, '42')
  assert.deepEqual(await api.restore(), c)
  await api.disconnect(c)
  assert.equal(store.size, 0)
})
test('Avbryt oppretter ingen økt og manuell adresse hopper over Cloud-oppslag', async () => {
  const { api, calls, store } = harness(true)
  await assert.rejects(api.connect())
  assert.equal(store.size + calls.length, 0)
  const manual = harness()
  await manual.api.connect('lab.example.org')
  assert.equal(manual.screens.length, 1)
  assert.equal(manual.screens[0].origin, 'https://lab.example.org')
})
