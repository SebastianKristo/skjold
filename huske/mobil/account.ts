import { callback, discovery, destination } from './cloud'
import * as Secure from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { openAuthSessionAsync } from 'expo-web-browser'
import { request, server, type Connection } from './calendar'
const key = 'huske.kalender'
export async function restore(): Promise<Connection | null> {
  const saved = await Secure.getItemAsync(key)
  if (!saved) return null
  const c = JSON.parse(saved)
  return { origin: server(c.origin), token: c.token, account: c.account }
}
export async function disconnect(c: Connection) {
  await Secure.deleteItemAsync(key)
  try {
    await request(c, '/finans/api/auth/logout', {})
    return true
  } catch {
    return false
  }
}
async function findServer() {
  const state = Crypto.randomUUID()
  const result = await openAuthSessionAsync(discovery(state), callback)
  if (result.type !== 'success') throw Error('Avbrutt')
  return destination(result.url, state)
}
export async function connect(input?: string): Promise<Connection> {
  const origin = input === undefined ? await findServer() : server(input),
    redirect = 'huske://auth',
    client = 'huske'
  const state = Crypto.randomUUID(),
    code_verifier = Crypto.randomUUID() + Crypto.randomUUID()
  const cc = (
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, code_verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    })
  )
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  const query = new URLSearchParams({ client, redirect, state, cc, cc_method: 'S256' })
  const result = await openAuthSessionAsync(
    origin + '/api/auth/skjold/start?' + query.toString(),
    redirect
  )
  if (result.type !== 'success') throw Error('Avbrutt')
  const returned = new URL(result.url)
  const code = returned.searchParams.get('code')
  if (
    returned.protocol !== 'huske:' ||
    returned.host !== 'auth' ||
    returned.searchParams.get('state') !== state ||
    !code
  )
    throw Error('Avbrutt')
  const response = await request({ origin, token: '' }, '/api/auth/token', {
    client,
    redirect,
    code,
    code_verifier,
    device: 'Huske mobil',
  })
  if (!response || typeof response.token !== 'string' || !response.token) throw Error('Mangler tilgang')
  const c = {
    origin,
    token: response.token,
    account: response.user?.id == null ? undefined : String(response.user.id),
  }
  await Secure.setItemAsync(key, JSON.stringify(c), {
    keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  })
  return c
}
