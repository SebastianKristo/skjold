// Glimt gjennom Huske-serveren. Følger innloggingen, uten noe å slå på (docs/KONTRAKT6.md).
import { fetch } from 'expo/fetch'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import type { Connection } from './calendar'
import { GlimtFeil, STATUS, erStatus, lesStrom, pause, proverIgjen, type Kall, type Status, type Svar } from './glimt'
import { HODE, V6, kall as hent } from './synk6'
import { skjul } from './runde'

async function* deler(b: ReadableStream<Uint8Array>) {
  const r = b.getReader()
  try { for (;;) { const { done, value } = await r.read(); if (done) return; yield value } } finally { void r.cancel().catch(() => {}) }
}
export type GlimtBruk = { status: Status; tekst: string; provIgjen: () => void; spor: (k: Kall, signal: AbortSignal, arbeid: (n: number) => void) => Promise<Svar> }
export function useGlimt(c: Connection | null, gammel: boolean): GlimtBruk {
  const [s, sett] = useState<{ status: Status; tekst: string }>({ status: 'ikke_innlogget', tekst: STATUS.ikke_innlogget }), [runde, igjen] = useState(0)
  const naa = useRef(c); naa.current = c
  const status = useRef(s.status); status.current = s.status
  useEffect(() => {
    if (!c) { sett({ status: 'ikke_innlogget', tekst: STATUS.ikke_innlogget }); return }
    if (gammel) { sett({ status: 'ikke_satt_opp', tekst: 'Serveren må oppdateres for å bruke Glimt.' }); return }
    const stopp = new AbortController()
    let vent: ReturnType<typeof setTimeout> | undefined, forsok = 0
    sett({ status: 'sjekker', tekst: STATUS.sjekker })
    const sjekk = async () => {
      let ny: Status = 'frakoblet', tekst = ''
      try {
        const r = await hent(c, '/glimt', { signal: stopp.signal })
        if (erStatus(r?.status)) { ny = r.status; tekst = typeof r.tekst === 'string' ? r.tekst.slice(0, 300) : '' }
      } catch (e) { const k = skjul(e); if (k === 401) ny = 'ikke_innlogget'; else if (k === 403) ny = 'ikke_tilgang'; else if (k === 404) ny = 'ikke_satt_opp' }
      if (stopp.signal.aborted) return
      sett({ status: ny, tekst: tekst || STATUS[ny] })
      if (proverIgjen(ny)) vent = setTimeout(sjekk, pause(forsok++))
    }
    void sjekk()
    const app = AppState.addEventListener('change', (a) => { if (a === 'active' && status.current !== 'paa' && status.current !== 'sjekker') { clearTimeout(vent); forsok = 0; void sjekk() } })
    return () => { stopp.abort(); clearTimeout(vent); app.remove() }
  }, [c, gammel, runde])
  const spor = useCallback(async (k: Kall, signal: AbortSignal, arbeid: (n: number) => void) => {
    const c = naa.current
    if (!c) throw new GlimtFeil('tilgang')
    const egen = new AbortController(), av = () => egen.abort()
    signal.addEventListener('abort', av)
    const klokke = setTimeout(av, 180000)
    // Et svar som kommer etter utlogging eller kontobytte, hører til en annen konto og kastes.
    const riktig = () => { if (signal.aborted) throw new GlimtFeil('nett', 'Stoppet'); if (naa.current !== c) throw new GlimtFeil('tilgang') }
    try {
      const r = await fetch(c.origin + V6 + '/glimt', { method: 'POST', signal: egen.signal, credentials: 'omit', redirect: 'error', headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json', Accept: 'application/x-ndjson', ...HODE }, body: JSON.stringify(k) })
      riktig()
      // 429 betyr at grensen er nådd. Utkastet beholdes, og brukeren kan prøve igjen.
      if (!r.ok || !r.body) throw new GlimtFeil(r.status === 401 || r.status === 403 ? 'tilgang' : r.status === 413 ? 'stor' : r.status === 429 ? 'opptatt' : r.status === 503 ? 'modell' : 'nett')
      const svar = await lesStrom(deler(r.body as never), k, (n) => { if (!signal.aborted && naa.current === c) arbeid(n) })
      riktig()
      return svar
    } catch (e) {
      riktig()
      if (e instanceof GlimtFeil) { if (e.kode === 'modell' || e.kode === 'nett' || e.kode === 'tilgang') igjen((n) => n + 1); throw e }
      throw new GlimtFeil(egen.signal.aborted ? 'tid' : 'nett')
    } finally { clearTimeout(klokke); signal.removeEventListener('abort', av); egen.abort() }
  }, [])
  return { ...s, spor, provIgjen: () => igjen((n) => n + 1) }
}
