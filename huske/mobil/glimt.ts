// Skjold Huske 6 · Glimt gjennom Huske-serveren. Ingen egen adresse, kode eller modell her (docs/KONTRAKT6.md).
// Ren kode: lager utvalget som sendes, leser NDJSON-svaret og kontrollerer det på nytt før brukeren ser det.
import { dagerI } from './felles/tolk.js'
import { finn, innboks, feltene, klokke, lik, minutt, nyId, oppgaveStandard, type Endring, type Lager, type Oppgave } from './modell.ts'

export type Handling = 'tolk' | 'del_opp' | 'planlegg' | 'spor'
export const HANDLING: Record<Handling, string> = { tolk: 'Spør Glimt', del_opp: 'Del opp', planlegg: 'Planlegg dagen', spor: 'Spør om oppgavene' }
export type Status = 'paa' | 'ikke_tilgang' | 'ikke_innlogget' | 'frakoblet' | 'mangler_modell' | 'ikke_satt_opp' | 'sjekker'
export const STATUS: Record<Status, string> = {
  paa: 'På', sjekker: 'Sjekker …', ikke_tilgang: 'Kontoen din har ikke tilgang til Glimt.', ikke_innlogget: 'Logg inn med Skjold for å bruke Glimt.',
  frakoblet: 'Får ikke kontakt med Glimt nå. Prøver igjen.', mangler_modell: 'Glimt mangler en modell akkurat nå. Prøver igjen.', ikke_satt_opp: 'Glimt er ikke satt opp på serveren.',
}
export const erStatus = (x: unknown): x is Status => typeof x === 'string' && x !== 'sjekker' && Object.hasOwn(STATUS, x)
export const proverIgjen = (s: Status) => s === 'frakoblet' || s === 'mangler_modell'
/** 30 sekunder, så dobbelt så lenge for hver gang, høyst 5 minutter. */
export const pause = (forsok: number) => Math.min(300000, 30000 * 2 ** Math.max(0, forsok))

export type Kode = 'tilgang' | 'modell' | 'svar' | 'stor' | 'nett' | 'tid' | 'opptatt'
export const KODE: Record<Kode, string> = {
  tilgang: 'Du har ikke tilgang til Glimt. Logg inn på nytt og prøv igjen.', modell: 'Glimt er ikke klar ennå. Prøv igjen om litt.', svar: 'Glimt ga ikke et gyldig forslag. Prøv en annen formulering.',
  stor: 'For mye tekst. Kort ned teksten eller velg færre oppgaver.', nett: 'Får ikke kontakt med Glimt. Sjekk nettet.', tid: 'Glimt brukte for lang tid. Prøv igjen.', opptatt: 'Glimt er opptatt. Prøv igjen om litt.',
}
export class GlimtFeil extends Error {
  kode: Kode
  constructor(kode: Kode, tekst?: string) { super(tekst || KODE[kode]); this.kode = kode }
}

export type Rad = { ref: string; tittel: string; dag?: string; minutt?: number; liste?: string; prioritet?: number; deler?: string[]; notat?: string }
export type Kall = { handling: Handling; tekst: string; idag: string; minutt: number; tidssone: string; lister: string[]; oppgaver: Rad[] }
export type Ny = { tittel: string; dag: string | null; minutt: number | null; liste: string | null; prioritet: number; deler: string[] }
export type Flytt = { ref: string; dag: string; minutt: number | null; grunn: string }
export type Svar = { nye: Ny[]; endringer: Flytt[]; rekkefolge: string[]; svar: string; kilder: string[]; usikkert: string[] }

/** Fjerner lenker og adresser. Bilder og vedlegg er aldri med. */
export const rens = (s: string) => s.replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.|data:|mailto:)\S*|\S+@\S+\.\S+|(?:[a-z0-9æøå-]+\.)+(?:no|com|net|org|io|dev|se|dk|eu|info)\b\S*/gi, '[fjernet]')

export function lagKall(l: Lager, valg: { handling: Handling; tekst: string; oppgaver: string[]; notater?: boolean; idag: string; minutt: number; tidssone: string; ref?: () => string }): { kall: Kall; ider: Map<string, string> } {
  const ider = new Map<string, string>()
  const oppgaver = valg.oppgaver.flatMap((id): Rad[] => {
    const t = finn(l, 'task', id)
    if (!t) return []
    let ref = ''
    do ref = (valg.ref ?? (() => nyId().replace(/-/g, '').slice(0, 8)))()
    while (ider.has(ref))
    ider.set(ref, id)
    const m = minutt(t.time)
    return [{
      ref, tittel: rens(t.title), ...(t.due ? { dag: t.due } : {}), ...(t.due && m !== null ? { minutt: m } : {}), liste: finn(l, 'list', t.list)?.name ?? 'Innboks',
      ...(t.prio ? { prioritet: t.prio } : {}), ...(t.subs.length ? { deler: t.subs.map((s) => rens(s.n)) } : {}), ...(valg.notater && t.note.trim() ? { notat: rens(t.note) } : {}),
    }]
  })
  const kall: Kall = { handling: valg.handling, tekst: rens(valg.tekst.trim()), idag: valg.idag, minutt: valg.minutt, tidssone: valg.tidssone, lister: [...new Set(l.list.map((x) => x.name))].slice(0, 100), oppgaver }
  if (kall.tekst.length > 3000 || oppgaver.length > 60 || JSON.stringify(kall).length > 10000) throw new GlimtFeil('stor')
  return { kall, ider }
}

const tekst = (x: unknown, maks: number): x is string => typeof x === 'string' && !!x.trim() && !['…', '...'].includes(x.trim()) && x.length <= maks
/** Dagen må finnes. Klokkeslettet må finnes den dagen der brukeren er (sommertid). */
export function gyldigTid(dag: unknown, min: unknown): boolean {
  if (dag == null) return min == null
  if (typeof dag !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(dag)) return false
  const [y, m, d] = dag.split('-').map(Number)
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > dagerI(y, m)) return false
  if (min == null) return true
  if (!Number.isInteger(min) || (min as number) < 0 || (min as number) > 1439) return false
  const t = new Date(y, m - 1, d, 0, min as number)
  return t.getDate() === d && t.getHours() * 60 + t.getMinutes() === min
}
export function sjekk(x: any, k: Kall): Svar {
  const feil = () => { throw new GlimtFeil('svar') }
  if (!x || typeof x !== 'object' || Array.isArray(x)) feil()
  const liste = (a: unknown, maks: number): any[] => (a == null ? [] : Array.isArray(a) && a.length <= maks ? a : (feil() as never))
  const kjent = new Set(k.oppgaver.map((o) => o.ref))
  const refs = (a: unknown) => [...new Set(liste(a, 60))].filter((r) => kjent.has(r)) as string[]
  const ut: Svar = { nye: [], endringer: [], rekkefolge: [], svar: '', kilder: [], usikkert: liste(x.usikkert, 10) }
  if (!ut.usikkert.every((u) => tekst(u, 250))) feil()
  if (k.handling === 'tolk' || k.handling === 'del_opp') {
    ut.nye = liste(x.nye, 20).map((n): Ny => {
      const deler = liste(n?.deler, 20), p = n?.prioritet ?? 0
      if (!tekst(n?.tittel, 250) || !Number.isInteger(p) || p < 0 || p > 3 || !deler.every((d) => tekst(d, 200)) || !gyldigTid(n.dag, n.minutt)) feil()
      return { tittel: n.tittel.trim().slice(0, 200), dag: n.dag ?? null, minutt: n.minutt ?? null, prioritet: p, deler: deler.map((d) => d.trim()), liste: k.lister.includes(n.liste) ? n.liste : null }
    })
    if (!ut.nye.length) feil()
    if (k.handling === 'del_opp' && (ut.nye.length !== 1 || ut.nye[0].deler.length < 3 || ut.nye[0].deler.length > 7)) feil()
  } else if (k.handling === 'planlegg') {
    const brukt = new Set<string>()
    ut.endringer = liste(x.endringer, 60).filter((e) => kjent.has(e?.ref)).map((e): Flytt => {
      if (brukt.has(e.ref) || !tekst(e.grunn, 250) || e.dag == null || !gyldigTid(e.dag, e.minutt)) feil()
      brukt.add(e.ref)
      return { ref: e.ref, dag: e.dag, minutt: e.minutt ?? null, grunn: e.grunn.trim() }
    })
    ut.rekkefolge = refs(x.rekkefolge)
    if (tekst(x.svar, 400)) ut.svar = x.svar.trim()
    if (!ut.endringer.length && !ut.rekkefolge.length) feil()
  } else {
    if (!tekst(x.svar, 900)) feil()
    ut.svar = x.svar.trim()
    ut.kilder = refs(x.kilder)
    // Oppgir Glimt bare kilder som ikke finnes, kan svaret ikke etterprøves.
    if (!ut.kilder.length && liste(x.kilder, 60).length) feil()
  }
  return ut
}

/** Leser NDJSON etter hvert som det kommer. Gir svaret når «svar» kommer, og kaster ved «feil» eller avbrutt strøm. */
export async function lesStrom(deler: AsyncIterable<Uint8Array | string>, k: Kall, arbeid?: (tegn: number) => void): Promise<Svar> {
  const d = new TextDecoder()
  let rest = '', sum = 0
  const linje = (s: string): Svar | undefined => {
    if (!s.trim()) return
    let x: any
    try { x = JSON.parse(s) } catch { throw new GlimtFeil('svar') }
    if (x?.type === 'arbeid') arbeid?.(Number(x.tegn) || 0)
    if (x?.type === 'feil') throw new GlimtFeil(Object.hasOwn(KODE, x.kode) ? x.kode : 'svar')
    if (x?.type === 'svar') return sjekk(x.svar, k)
  }
  for await (const b of deler) {
    const t = typeof b === 'string' ? b : d.decode(b, { stream: true })
    sum += t.length
    if (sum > 1_000_000) throw new GlimtFeil('svar')
    rest += t
    for (let i; (i = rest.indexOf('\n')) >= 0; ) {
      const s = linje(rest.slice(0, i))
      rest = rest.slice(i + 1)
      if (s) return s
    }
  }
  const s = linje(rest)
  if (!s) throw new GlimtFeil('nett')
  return s
}

// ── fra forslag til endringer ──────────────────────────────────────────────
export function nyeEndringer(l: Lager, nye: Ny[], varsel: number | null): Endring[] {
  let pos = l.task.reduce((m, t) => Math.max(m, t.pos), 0)
  return nye.filter((n) => n.tittel.trim()).map((n): Endring => {
    const liste = l.list.find((x) => x.name === n.liste) ?? innboks(l)
    const t: Omit<Oppgave, 'id'> = { ...oppgaveStandard(l), title: n.tittel.trim().slice(0, 200), list: liste.id, due: n.dag, time: n.dag && n.minutt !== null ? klokke(n.minutt) : null, prio: n.prioritet, alarm: varsel, subs: n.deler.filter((d) => d.trim()).map((d) => ({ id: nyId(), n: d.trim().slice(0, 200), done: false })), pos: ++pos }
    return { kind: 'task', id: nyId(), ny: { ...feltene('task', t), created: Date.now() } }
  })
}
export const delEndring = (t: Oppgave, deler: string[]): Endring[] =>
  deler.some((d) => d.trim()) ? [{ kind: 'task', id: t.id, set: { subs: [...t.subs, ...deler.filter((d) => d.trim()).map((d) => ({ id: nyId(), n: d.trim().slice(0, 200), done: false }))].slice(0, 50) } }] : []
/** Oppgaver som er endret eller slettet mens Glimt jobbet, flyttes ikke. */
export function flyttEndringer(l: Lager, da: Lager, flytt: Flytt[], ider: Map<string, string>): { endringer: Endring[]; utdatert: number } {
  let utdatert = 0
  const endringer = flytt.flatMap((f): Endring[] => {
    const id = ider.get(f.ref), t = finn(l, 'task', id), g = finn(da, 'task', id)
    if (!t || !g || t.done || t.due !== g.due || t.time !== g.time || !lik(t.title, g.title)) { utdatert++; return [] }
    return [{ kind: 'task', id: t.id, set: { due: f.dag, time: f.minutt === null ? null : klokke(f.minutt), snoozeUntil: null } }]
  })
  return { endringer, utdatert }
}
