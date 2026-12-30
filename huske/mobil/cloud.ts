import { server } from './calendar.ts'
import { RUTER, bildeAdresse } from './innloggingPlassholder.ts'

export type Service = 'huske' | 'lab'
export const callback = 'skjoldhuskemobil://finn'
export function discovery(state: string, service: Service, cloud: string, metode?: string) {
  const query = new URLSearchParams({ tjeneste: service, redirect_uri: callback, state, ...(metode ? { login_hint: metode } : {}) })
  return cloud + RUTER.finn + '?' + query.toString()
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
        ? 'Fant ingen Huske-server. Sjekk tilkoblingen i Skjold Cloud eller skriv adressen under Finn eller bytt server.'
        : 'Fant ingen Skjoldlab-server for Kalender. Du kan fortsatt bruke Huske.'
    )
  if (q.get('error') === 'access_denied') throw Error('Avvist')
  if (q.has('error') || q.getAll('server').length !== 1) throw Error('Avbrutt')
  const value = q.get('server')!
  if (!/^https:\/\//i.test(value)) throw Error('Krever HTTPS')
  return server(value)
}
/** `fra` er serveren og domenet kontoen hører til. Bilder fra andre steder vises ikke. */
export function profile(data: unknown, account?: string, fra: { origin?: string; domene?: string | null } = {}) {
  if (data && typeof data === 'object' && 'user' in data) data = data.user
  if (!data || typeof data !== 'object' || !account || !('id' in data) || String(data.id) !== account)
    return null
  const u = data as Record<string, unknown>
  const name = [u.name, u.displayName, u.username].find((x) => typeof x === 'string' && x.trim())
  return {
    name: typeof name === 'string' ? name.trim().slice(0, 90) : 'Skjold-konto',
    avatar: bildeAdresse(u.avatarUrl, fra.origin, fra.domene),
  }
}

/** Adressen er alt kontrollert i profile(). Tilgangen sendes bare til egen server. */
export function avatarSource(
  avatar: string | undefined,
  connection: { origin: string; token: string } | null
) {
  if (!avatar || !connection) return
  if (avatar.startsWith('https://')) return { uri: avatar }
  return { uri: connection.origin + avatar, headers: { Authorization: 'Bearer ' + connection.token } }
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
