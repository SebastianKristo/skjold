import { profile, DiscoveryError } from './cloud'
import { useEffect, useRef, useState } from 'react'
import { restore, connect, disconnect } from './account'
import { eventBody, getEvents, onDay, request, type Appointment, type Connection } from './calendar'
import { monthGrid, shift, type Task } from './plan'

export function useCalendar(day: string, refresh: number) {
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
  const [items, setItems] = useState<Appointment[]>([])
  const [status, message] = useState('')
  const [busy, working] = useState(true)
  const [loadError, issue] = useState('')
  const [version, reload] = useState(0)
  const pending = useRef(false)
  const dates = monthGrid(day),
    from = shift(dates[0], -1),
    to = shift(dates[41], 1)
  useEffect(() => {
    restore()
      .then(setConnection)
      .catch(() => message('Kunne ikke åpne lagret tilkobling.'))
      .finally(() => working(false))
  }, [])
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
    origin: connection?.origin,
    items,
    status,
    loadError,
    busy,
    events: (d: string) => items.filter((e) => onDay(e, d) !== null),
    retry: () => reload((v) => v + 1),
    login: (address?: string) =>
      run(async () => {
        setConnection(await connect(address))
      }, 'Innloggingen ble ikke fullført. Sjekk at kontoen har tilgang til Skjoldlab og prøv igjen.'),
    logout: () =>
      run(async () => {
        if (!connection) return
        const result = disconnect(connection)
        setItems([])
        setConnection(null)
        if (!(await result)) message('Koblet fra lokalt. Kontroller enheten i Skjoldlab.')
      }, 'Kontroller tilkoblingen før du lukker appen.'),
    send: async (t: Task) => {
      if (!connection) throw Error('Ikke tilkoblet')
      const r = await request(connection, '/api/kalender/events', eventBody(t))
      if (!r?.ok) throw Error('Ingen bekreftelse')
      reload((v) => v + 1)
      message('Avtalen ble lagt i Skjold Kalender.')
    },
  }
}
