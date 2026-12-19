import { profile, DiscoveryError, type Service } from './cloud'
import { useEffect, useRef, useState } from 'react'
import { restore, connect, disconnect } from './account'
import { eventBody, getEvents, onDay, request, type Appointment, type Connection } from './calendar'
import { monthGrid, shift, type Task } from './plan'

export function useAccount(service: Service) {
  const [connection, setConnection] = useState<Connection | null>(null)
  const [identity, identify] = useState<ReturnType<typeof profile>>(null)
  useEffect(() => {
    identify(null)
    if (!connection?.account) return
    const controller = new AbortController()
    request(connection, '/api/me', undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) identify(profile(result, connection.account))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [connection])
  const [status, message] = useState('')
  const [busy, working] = useState(true)
  const pending = useRef(false)
  useEffect(() => {
    restore(service)
      .then(setConnection)
      .catch(() => message('Kunne ikke åpne lagret tilkobling.'))
      .finally(() => working(false))
  }, [service])
  async function run(work: () => Promise<void>, failure: string) {
    if (pending.current || busy) return
    pending.current = true
    working(true)
    message('')
    try {
      await work()
    } catch (e) {
      message(
        e instanceof DiscoveryError
          ? e.message
          : e instanceof Error && e.message === 'Avbrutt'
            ? 'Innloggingen ble avbrutt.'
            : failure
      )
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
    login: (address?: string) =>
      run(async () => {
        setConnection(await connect(service, address))
      }, 'Innloggingen ble ikke fullført. Prøv igjen eller velg Avanserte valg.'),
    logout: () =>
      run(async () => {
        if (!connection) return
        const result = disconnect(connection, service)
        setConnection(null)
        if (!(await result)) message('Koblet fra lokalt. Kontroller enheten på serveren.')
      }, 'Kontroller tilkoblingen før du lukker appen.'),
  }
}

export function useCalendar(day: string, refresh: number) {
  const account = useAccount('lab')
  const { connection, message } = account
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
