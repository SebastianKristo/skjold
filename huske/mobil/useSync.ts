import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

import { type Connection } from './calendar'
import { registerSync } from './background'
import { runSync } from './calendarSync'
import { scope, changes } from './reconcile'
import type { Data } from './plan'

export function useSync(
  c: Connection | null,
  stored: Data | null,
  set: (d: Data) => void,
  refresh: number,
  paused: boolean,
  ready: boolean
) {
  const owner = scope(c)
  const enabled = !!owner && stored?.syncing === owner
  const [status, message] = useState('')
  const [background, problem] = useState('')
  const [revision, retry] = useState(0)
  useEffect(() => {
    if (!ready) return
    registerSync(enabled || !!stored?.mirror)
      .then(() => problem(''))
      .catch(() => problem('Bakgrunnssynk er utilgjengelig.'))
  }, [enabled, ready, stored?.mirror?.owner])
  useEffect(() => {
    if (!enabled || !c) {
      message('')
      return
    }
    if (paused || !ready) return
    const controller = new AbortController()
    let running = false
    async function tick() {
      if (!c || running || AppState.currentState === 'background' || controller.signal.aborted) return
      running = true
      try {
        const next = await runSync(c, controller.signal)
        if (!controller.signal.aborted && next) {
          if (JSON.stringify(stored) !== JSON.stringify(next)) set(next)
          message(
            'Sist synkronisert ' +
              new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })
          )
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          const code = e instanceof Error ? e.message : ''
          message(
            code === '404'
              ? 'Oppdater Skjoldlab for å bruke synkronisering.'
              : code === '401'
              ? 'Logg inn på nytt.'
              : code === '400'
              ? 'Kontroller tittel og tid på ventende oppgaver.'
              : 'Kunne ikke synkronisere. Prøver igjen automatisk.'
          )
        }
      } finally {
        running = false
      }
    }
    const first = setTimeout(tick, 400)
    const timer = setInterval(tick, 60000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      controller.abort()
    }
  }, [c, enabled, stored, refresh, revision, paused, ready, set])
  const blocked =
    owner && stored ? stored.tasks.some((t) => t.link?.owner === owner && t.link.blocked) : false
  const conflicts =
    owner && stored ? stored.tasks.filter((t) => t.link?.owner === owner && t.link?.conflict).length : 0
  return {
    owner,
    enabled,
    blocked,
    status,
    background,
    conflicts,
    pending: owner && stored ? changes(stored, owner).length : 0,
    retry: () => retry((v) => v + 1),
  }
}
