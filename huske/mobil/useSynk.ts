// Når Huske synkes: ved åpning, etter endringer, når nettet er tilbake og hvert minutt mens appen vises.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import { registerSync } from './background'
import type { Connection } from './calendar'
import { runHuske } from './calendarSync'
import { butikk } from './lager'
import type { Konflikt, Lager } from './modell'
import { scope } from './reconcile'
import { brukMin, glem } from './synk6'
import { skjul } from './runde'

export type SynkStatus = 'ingen' | 'henter' | 'ok' | 'uten_nett' | 'logg_inn' | 'vent' | 'feil'
export const SYNKTEKST: Record<SynkStatus, string> = {
  ingen: '', henter: 'Synkroniserer …', ok: 'Oppdatert', uten_nett: 'Uten nett. Endringene er lagret på telefonen.', logg_inn: 'Logg inn på nytt for å synkronisere. Alt er lagret på telefonen.',
  vent: 'Serveren er opptatt. Prøver igjen om litt.', feil: 'Fikk ikke synkronisert. Prøver igjen.',
}
export function useSynk(c: Connection | null, klar: boolean) {
  const lager = useSyncExternalStore(butikk.lytt, () => butikk.lager)
  const [status, sett] = useState<SynkStatus>('ingen'), [sist, naar] = useState(0), [blokkert, blokker] = useState(false)
  const eier = scope(c), kjor = useRef<() => void>(() => {})
  useEffect(() => { if (klar) void registerSync(!!c).catch(() => {}) }, [klar, c])
  useEffect(() => {
    if (!klar || !c) { sett('ingen'); return }
    if (!eier) { sett('logg_inn'); return }
    const stopp = new AbortController()
    let ur: ReturnType<typeof setTimeout> | undefined, gaar = false, igjen = false, feil = 0
    const plan = (ms: number) => { clearTimeout(ur); if (!stopp.signal.aborted) ur = setTimeout(tikk, ms) }
    async function tikk() {
      if (gaar) { igjen = true; return }
      if (AppState.currentState === 'background' || stopp.signal.aborted) return
      gaar = true
      let neste = 60000, gikk = false
      sett((s) => (s === 'ok' ? s : 'henter'))
      try {
        const r = await runHuske(c!, stopp.signal)
        if (stopp.signal.aborted) return
        feil = 0; gikk = true; sett('ok'); naar(Date.now()); blokker(!!r?.blokkert)
      } catch (e) {
        if (stopp.signal.aborted) return
        const k = skjul(e)
        sett(k === 401 ? 'logg_inn' : k === 429 ? 'vent' : k ? 'feil' : 'uten_nett')
        // Uten nett prøves det raskt igjen, og så sjeldnere. Køen ligger trygt i lageret.
        neste = k === 401 ? 300000 : k === 429 ? 60000 : Math.min(60000, 5000 * 2 ** feil++)
      } finally {
        gaar = false
        if (igjen && gikk) neste = butikk.lager?.gammel ? 15000 : 300
        igjen = false
        plan(neste)
      }
    }
    kjor.current = () => plan(0)
    // Egne endringer sendes litt etter siste tastetrykk.
    let ko = butikk.lager?.ko.length ?? 0, forrige = butikk.lager
    const fra = butikk.lytt(() => {
      const l = butikk.lager
      if (!l || l === forrige) return
      const ny = l.ko.length > ko || l.ko.some((o) => !o.sendt) || (l.gammel && l.task !== forrige?.task) || l.file.some((f) => f.venter && !f.feil)
      ko = l.ko.length; forrige = l
      if (ny && !gaar && !feil) plan(900); else if (ny) igjen = true
    })
    const app = AppState.addEventListener('change', (a) => { if (a === 'active') { feil = 0; plan(0) } })
    const paaNett = () => { feil = 0; plan(0) }
    if (Platform.OS === 'web') globalThis.addEventListener?.('online', paaNett)
    plan(0)
    return () => { stopp.abort(); clearTimeout(ur); fra(); app.remove(); if (Platform.OS === 'web') globalThis.removeEventListener?.('online', paaNett) }
  }, [c, eier, klar])
  return { status, tekst: SYNKTEKST[status], sist, blokkert, venter: (lager?.ko.length ?? 0) + (lager?.file.filter((x) => x.venter && !x.feil).length ?? 0), igjen: useCallback(() => kjor.current(), []),
    /** Løser en konflikt: send min versjon på nytt, eller behold den som ligger på serveren. */
    loes: (k: Konflikt, min: boolean) => { if (butikk.lager) butikk.sett(min ? brukMin(butikk.lager, k) : glem(butikk.lager, k)) },
    /** Felt som bare hører til telefonen. */
    sett: (x: Partial<Pick<Lager, 'vaner' | 'syncing' | 'kalenderAv' | 'spurt'>>) => { if (butikk.lager) butikk.sett({ ...butikk.lager, ...x }) },
  }
}
