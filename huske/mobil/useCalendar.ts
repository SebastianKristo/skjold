import { calendarOrigin, profile, DiscoveryError, type Service } from './cloud'
import { useEffect, useRef, useState } from 'react'
import { restore, connect, onDeviceLogin } from './account'
import { egetDomene, loggUt, utfall } from './innlogging'
import { MELDING } from './innloggingTekster'
import { RUTER } from './innloggingPlassholder'
import { eventBody, getEvents, onDay, request, type Appointment, type Connection, type Vei } from './calendar'
import { scope } from './reconcile'
import { monthGrid, shift, type Task } from './plan'

export function useAccount(service: Service, refresh = 0, demo = false) {
  const [connection, setConnection] = useState<Connection | null>(null)
  const [identity, identify] = useState<ReturnType<typeof profile>>(null)
  useEffect(() => { if (service === "huske" && !demo) return onDeviceLogin(setConnection) }, [service, demo])
  useEffect(() => {
    if (!connection?.account) {
      identify(null)
      return
    }
    const controller = new AbortController()
    request(connection, '/api/me', undefined, controller.signal)
      .then(async (result) => {
        const domene = await egetDomene()
        if (!controller.signal.aborted) identify(profile(result, connection.account, { origin: connection.origin, domene }))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [connection, refresh])
  const [status, message] = useState('')
  const [busy, working] = useState(true)
  const pending = useRef(false)
  useEffect(() => {
    if (demo) { working(false); return }
    restore(service)
      .then(setConnection)
      .catch(() => message('Kunne ikke åpne lagret tilkobling.'))
      .finally(() => working(false))
  }, [service])
  async function run(work: () => Promise<void>, failure: string) {
    if (demo || pending.current || busy) return
    pending.current = true
    working(true)
    message('')
    try {
      await work()
    } catch (e) {
      const u = utfall(e)
      // «avbrutt»: brukeren lukket vinduet. Det er ikke en feil.
      message(e instanceof DiscoveryError ? e.message : u === 'avbrutt' ? '' : u === 'ukjent' ? failure : MELDING[u])
    } finally {
      pending.current = false
      working(false)
    }
  }
  return {
    connection,
    identity,
    status,
    busy,
    message,
    login: (address?: string, metode?: string, owner?: string, vei?: Vei) =>
      run(async () => {
        setConnection(await connect(service, address, owner, metode, vei))
      }, 'Innloggingen ble ikke fullført. Prøv igjen, eller bytt Skjold-domene.'),
    logout: () =>
      run(async () => {
        if (!connection) return
        const result = loggUt(connection, service)
        setConnection(null)
        if (!(await result)) message('Koblet fra lokalt. Kontroller enheten på serveren.')
      }, 'Kontroller tilkoblingen før du lukker appen.'),
  }
}

export function useCalendar(
  day: string,
  refresh: number,
  huske: Connection | null,
  ready: boolean,
  disabled: boolean,
  demo = false
) {
  const account = useAccount('lab', 0, demo)
  const owner = scope(huske)
  const { message } = account
  const mismatch = !!account.connection?.huskeOwner && account.connection.huskeOwner !== owner
  const connection = mismatch ? null : account.connection
  const attempted = useRef<Connection | null>(null)
  const [finding, findingNow] = useState(false)
  useEffect(() => {
    if (!ready || account.busy) return
    if (mismatch) {
      void account.logout()
      return
    }
    if (!huske || !owner || disabled || connection || attempted.current === huske) return
    const controller = new AbortController()
    const signal = controller.signal
    findingNow(true)
    async function discover(c: Connection) {
      try {
        const address = calendarOrigin(await request(c, '/api/apps', undefined, signal))
        if (signal.aborted || !address) return
        const info = await request({ origin: address, token: '' }, RUTER.oppdag, undefined, signal)
        if (signal.aborted || info?.app !== 'homelab' || !info.skjoldInnlogging) return
        attempted.current = c
        await account.login(address, undefined, owner)
      } catch {
        if (!signal.aborted) message('Kunne ikke finne Kalender nå. Prøver igjen når du åpner appen.')
      } finally {
        if (!signal.aborted) findingNow(false)
      }
    }
    void discover(huske)
    return () => {
      controller.abort()
      findingNow(false)
    }
  }, [ready, account.busy, mismatch, huske, owner, connection, disabled, refresh])

  const [items, setItems] = useState<Appointment[]>([])
  const [loadError, issue] = useState('')
  const [version, reload] = useState(0)
  const dates = monthGrid(day),
    from = shift(dates[0], -1),
    to = shift(dates[41], 1)
  useEffect(() => {
    const controller = new AbortController()
    setItems([])
    issue('')
    if (connection) {
      issue('Henter avtaler …')
      getEvents(connection, from, to, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setItems(result)
            issue('')
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted)
            issue(e.message === '401' ? 'Logg inn på nytt.' : 'Kunne ikke hente avtaler. Prøv igjen.')
        })
    }
    return () => controller.abort()
  }, [connection, from, to, version, refresh])
  return {
    ...account,
    connection,
    finding,
    login: (address?: string, metode?: string) => account.login(address, metode, owner),
    origin: connection?.origin,
    items,
    loadError,
    events: (d: string) => items.filter((e) => onDay(e, d) !== null),
    retry: () => reload((v) => v + 1),
    send: async (t: Task) => {
      if (!connection) throw Error('Ikke tilkoblet')
      const r = await request(connection, '/api/kalender/events', eventBody(t))
      if (!r?.ok) throw Error('Ingen bekreftelse')
      reload((v) => v + 1)
      message('Avtalen ble lagt i Skjold Kalender.')
    },
  }
}
