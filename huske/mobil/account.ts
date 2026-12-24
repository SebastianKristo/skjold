import { skjoldAdresse } from './domeneLager'
import { callback, discovery, destination, DiscoveryError, type Service } from './cloud'
import * as Secure from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { Platform } from 'react-native'
import { openAuthSessionAsync } from 'expo-web-browser'
import { request, server, type Connection } from './calendar'
import { RUTER } from './innloggingPlassholder'
const ios = Platform.OS === 'ios'
const browserOptions = ios ? { preferEphemeralSession: true } : {}
const key = (service: Service) => (service === 'huske' ? 'huske.konto' : 'huske.kalender')
export async function restore(service: Service): Promise<Connection | null> {
  const saved = await Secure.getItemAsync(key(service))
  if (!saved) return null
  const c = JSON.parse(saved)
  return {
    origin: server(c.origin),
    token: c.token,
    account: c.account,
    ...(c.huskeOwner && { huskeOwner: c.huskeOwner }),
  }
}
export async function disconnect(c: Connection, service: Service) {
  await Secure.deleteItemAsync(key(service))
  try {
    await request(c, RUTER.utEgen, {})
    return true
  } catch {
    return false
  }
}
async function findServer(service: Service, metode: string) {
  const state = Crypto.randomUUID()
  const result = await openAuthSessionAsync(discovery(state, service, await skjoldAdresse(), metode), callback, browserOptions)
  if (result.type !== 'success') throw Error('Avbrutt')
  return destination(result.url, state, service)
}
export async function connect(
  service: Service,
  input?: string,
  huskeOwner?: string,
  metode = ios ? 'passkey' : 'valg'
): Promise<Connection> {
  let origin: string
  if (input === undefined) origin = await findServer(service, metode)
  else {
    try {
      origin = server(input)
    } catch {
      throw new DiscoveryError('Skriv en gyldig HTTPS-adresse uten sti.')
    }
  }
  if (service === 'huske') {
    const info = await request({ origin, token: '' }, RUTER.oppdag).catch(() => {
      throw new DiscoveryError(
        'Fikk ikke kontakt med Huske-serveren. Sjekk adressen og nettforbindelsen.'
      )
    })
    if (info?.app !== 'huske') throw new DiscoveryError('Adressen tilhører ikke en Huske-server.')
    if (!info.skjoldInnlogging)
      throw new DiscoveryError('Koble Huske-serveren til Skjold Cloud i serverens innstillinger først.')
  }
  const redirect = 'huske://auth',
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
  const query = new URLSearchParams({ client, redirect, state, cc, cc_method: 'S256', metode: input ? metode : 'valg' })
  if (ios && (!input || metode === 'passkey' || metode === 'valg' || !metode)) {
    query.set('passkey', '1')
    query.set('metode', 'passkey')
  }
  const result = await openAuthSessionAsync(
    origin + RUTER.start + '?' + query.toString(),
    redirect,
    browserOptions
  )
  if (result.type !== 'success') throw Error('Avbrutt')
  const returned = new URL(result.url)
  const code = returned.searchParams.get('code')
  if (
    returned.protocol !== 'huske:' ||
    returned.host !== 'auth' ||
    !['', '/'].includes(returned.pathname) ||
    returned.username ||
    returned.password ||
    returned.hash ||
    returned.searchParams.getAll('state').length !== 1 ||
    returned.searchParams.get('state') !== state
  )
    throw Error('Avbrutt')
  if (returned.searchParams.get('error') === 'access_denied') throw Error('Avbrutt')
  if (returned.searchParams.has('error') || returned.searchParams.getAll('code').length !== 1 || !code)
    throw new DiscoveryError(
      'Serveren kunne ikke godkjenne innloggingen. Kontroller tilgangen i Skjold Cloud.'
    )
  const response = await request({ origin, token: '' }, RUTER.bytte, {
    client,
    redirect,
    code,
    code_verifier,
    device: 'Huske',
  }).catch(() => {
    throw new DiscoveryError('Serveren kunne ikke fullføre innloggingen. Prøv å logge inn på nytt.')
  })
  if (service === 'huske' && !response?.user?.id)
    throw new DiscoveryError('Huske mangler konto-ID. Logg inn på nytt.')
  if (!response || typeof response.token !== 'string' || !response.token) throw Error('Mangler tilgang')
  const c = {
    ...(huskeOwner && { huskeOwner }),
    origin,
    token: response.token,
    account: response.user?.id == null ? undefined : String(response.user.id),
  }
  await Secure.setItemAsync(key(service), JSON.stringify(c), {
    keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }).catch(() => {
    throw new DiscoveryError('Kunne ikke lagre innloggingen. Lås opp telefonen og prøv igjen.')
  })
  return c
}

const deviceListeners = new Set<(connection: Connection) => void>()
export function onDeviceLogin(listener: (connection: Connection) => void) {
  deviceListeners.add(listener)
  return () => { deviceListeners.delete(listener) }
}

export const api = {
  async useSkjoldDevice(origin: string, token: string, profile: unknown) {
    const user = profile && typeof profile === 'object' && 'user' in profile ? profile.user : profile
    if (!user || typeof user !== 'object' || !('id' in user) || user.id == null ||
        !/^skm_[0-9a-f]{64}$/.test(token)) throw Error('Ugyldig enhetsøkt')
    const connection = { origin: server(origin), token, account: String(user.id) }
    await Secure.setItemAsync(key('huske'), JSON.stringify(connection), {
      keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    })
    deviceListeners.forEach(listener => listener(connection))
  },
}
