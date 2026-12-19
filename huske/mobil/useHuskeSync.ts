import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { read, save } from './device'
import { switchPlan } from './huskeSync'
import { runHuske } from './calendarSync'
import { scope } from './reconcile'
import type { Connection } from './calendar'
import type { Data } from './plan'

export function useHuskeSync(
  c: Connection | null,
  busy: boolean,
  stored: Data | null,
  set: (d: Data) => void,
  refresh: number,
  paused: boolean
) {
  const owner = scope(c)
  const [status, message] = useState('')
  const [revision, retry] = useState(0)
  const [problem, error] = useState('')
  const switching = stored?.mirror?.owner !== owner
  useEffect(() => {
    if (busy || !stored || !switching) return
    try {
      const next = switchPlan(read() ?? stored, owner)
      save(next)
      set(next)
      message('')
      error('')
    } catch {
      error('Kunne ikke åpne planen på telefonen. Kontroller ledig plass.')
    }
  }, [busy, stored, switching, owner, revision, set])
  useEffect(() => {
    if (!c || !owner || busy || switching || paused || !stored) return
    const controller = new AbortController()
    let running = false
    const tick = async () => {
      if (running || controller.signal.aborted || AppState.currentState === 'background') return
      running = true
      try {
        const result = await runHuske(c, controller.signal)
        if (!result || controller.signal.aborted) return
        if (result.blocked)
          message('Noe venter. Bruk maks 40 tegn i listenavn, 200 i titler og 2000 i notater.')
        else if (result.conflict)
          message('Endringer fra en annen enhet er beholdt. Se etter merkede kopier i Mine.')
        else
          message(
            'Synkronisert med Huske kl. ' +
              new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })
          )
      } catch (e) {
        if (!controller.signal.aborted)
          message(
            e instanceof Error && e.message === '401'
              ? 'Logg inn på nytt for å synkronisere.'
              : 'Lagret på telefonen. Prøver å synkronisere igjen automatisk.'
          )
      } finally {
        running = false
        if (!controller.signal.aborted) {
          try {
            const latest = read()
            if (latest?.mirror?.owner === owner && JSON.stringify(latest) !== JSON.stringify(stored))
              set(latest)
          } catch {
            message('Kunne ikke lese planen på telefonen.')
          }
        }
      }
    }
    const first = setTimeout(tick, 500)
    const timer = setInterval(tick, 30000)
    return () => {
      controller.abort()
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [owner, c, busy, switching, stored, set, paused, refresh, revision])
  return {
    switching,
    problem,
    status: owner ? status || 'Synkroniserer med Huske …' : 'Lagret på denne enheten.',
    retry: () => retry((v) => v + 1),
  }
}
