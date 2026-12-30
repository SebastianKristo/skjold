// Skjold Huske 6 · regner ut hvilke varsler telefonen skal ha. Ren kode, så sommertid og endringer kan testes.
import { pluss } from './felles/tolk.js'
import { sha256 } from './sha.ts'
import type { Oppgave } from './modell.ts'

export type Varsel = { id: string; oppgave: string; tid: number; tittel: string; tekst: string }
export type Varselvalg = { paa: boolean; heldag: string }
export const MAKS = 60

/** Tidspunktet for en lokal dag og et klokkeslett. Finnes ikke klokkeslettet (sommertid), brukes det første etter. */
export function lokalTid(dag: string, tid: string) {
  const [y, m, d] = dag.split('-').map(Number), [t, n] = tid.split(':').map(Number)
  return new Date(y, m - 1, d, t, n).getTime()
}
/** Hele dager flyttes på kalenderen. Da er «1 dag før» på samme klokkeslett også når klokka stilles. */
export function varselTid(t: Pick<Oppgave, 'due' | 'time' | 'alarm' | 'snoozeUntil' | 'done'>, heldag: string): number | null {
  if (t.done) return null
  if (t.snoozeUntil) return t.snoozeUntil
  if (!t.due || t.alarm === null) return null
  const dager = Math.floor(t.alarm / 1440)
  return lokalTid(pluss(t.due, -dager), t.time ?? heldag) - (t.alarm % 1440) * 60000
}
export function planlegg(oppgaver: Oppgave[], valg: Varselvalg, nu: number, listenavn: (id: string) => string = () => ''): Varsel[] {
  if (!valg.paa) return []
  return oppgaver.flatMap((t): Varsel[] => {
    const tid = varselTid(t, valg.heldag)
    if (tid === null || tid <= nu || t.kal?.removed) return []
    const naar = t.time ? 'Kl. ' + t.time : t.due ? 'I løpet av dagen' : 'Påminnelse'
    const liste = listenavn(t.list)
    const tekst = naar + (liste ? ' · ' + liste : '')
    // ID-en har med innholdet. Et uendret varsel får samme ID og blir stående urørt.
    return [{ id: 'huske-' + t.id + '-' + tid + '-' + sha256(t.title + '\n' + tekst).slice(0, 8), oppgave: t.id, tid, tittel: t.title, tekst }]
  }).sort((a, b) => a.tid - b.tid || a.id.localeCompare(b.id))
}
/** Hva som må avlyses og legges til. Alt annet røres ikke. */
export function forskjell(finnes: string[], plan: Varsel[]) {
  const vil = new Set(plan.map((v) => v.id)), har = new Set(finnes)
  return { avlys: finnes.filter((id) => id.startsWith('huske-') && !vil.has(id)), nye: plan.filter((v) => !har.has(v.id)) }
}
