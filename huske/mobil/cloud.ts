import { server } from './calendar.ts'

export type Service = 'huske' | 'lab'
export const callback = 'skjoldhuskemobil://finn'
export function discovery(state: string, service: Service, metode?: string) {
  const query = new URLSearchParams({ tjeneste: service, redirect_uri: callback, state, ...(metode ? { login_hint: metode } : {}) })
  return 'https://hjem.skjold-lab.com/finn-tjeneste?' + query.toString()
}
export class DiscoveryError extends Error {}
export function destination(input: string, state: string, service: Service = 'huske') {
  const url = new URL(input)
  const q = url.searchParams
  if (
    !state ||
    url.protocol !== 'skjoldhuskemobil:' ||
    url.host !== 'finn' ||
    url.username ||
    url.password ||
    !['', '/'].includes(url.pathname) ||
    url.hash ||
    q.getAll('state').length !== 1 ||
    q.get('state') !== state
  )
    throw Error('Ugyldig svar')
  if (q.get('error') === 'ingen')
    throw new DiscoveryError(
      service === 'huske'
        ? 'Fant ingen Huske-server. Sjekk tilkoblingen i Skjold Cloud eller skriv adressen under Avanserte valg.'
        : 'Fant ingen Skjoldlab-server for Kalender. Du kan fortsatt bruke Huske.'
    )
  if (q.has('error') || q.getAll('server').length !== 1) throw Error('Avbrutt')
  const value = q.get('server')!
  if (!/^https:\/\//i.test(value)) throw Error('Krever HTTPS')
  return server(value)
}
export function profile(data: unknown, account?: string) {
  if (data && typeof data === 'object' && 'user' in data) data = data.user
  if (!data || typeof data !== 'object' || !account || !('id' in data) || String(data.id) !== account)
    return null
  const u = data as Record<string, unknown>
  const name = [u.name, u.displayName, u.username].find((x) => typeof x === 'string' && x.trim())
  return {
    name: typeof name === 'string' ? name.trim().slice(0, 90) : 'Skjold-konto',
    avatar: avatarUrl(u.avatarUrl),
  }
}

function avatarUrl(value: unknown) {
  if (typeof value !== 'string') return
  if (/^\/api\/me\/avatar\?v=[a-f0-9]{1,32}$/.test(value)) return value
  if (
    /^https:\/\/hjem\.skjold-lab\.com\/oauth\/bilde\/[a-zA-Z0-9_%~-]+(?:\?v=[a-f0-9]{1,64})?$/.test(
      value
    )
  )
    return value
}

export function avatarSource(
  avatar: string | undefined,
  connection: { origin: string; token: string } | null
) {
  const uri = avatarUrl(avatar)
  if (!uri || !connection) return
  if (uri.startsWith('https://')) return { uri }
  return { uri: connection.origin + uri, headers: { Authorization: 'Bearer ' + connection.token } }
}

// Kalender kan ha egen nettadresse med /kalender/. Innloggingen er registrert på Lab.
export function calendarOrigin(data: unknown) {
  if (!data || typeof data !== 'object' || !('apps' in data) || !Array.isArray(data.apps)) return
  const apps = data.apps
  const calendar = apps.find((a) => a?.id === 'kalender' && a.kind === 'skjold-kalender')
  if (!calendar?.url) return
  const lab = apps.find((a) => a?.id === 'lab' && a.kind === 'skjold-lab')
  for (const address of [lab?.url, calendar.url]) {
    if (typeof address !== 'string' || !address.startsWith('https://')) continue
    try {
      return server(address.replace(/\/kalender\/?$/, ''))
    } catch {
      continue
    }
  }
}
