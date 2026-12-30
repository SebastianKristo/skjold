// Skjold Huske 6 · flytter planen fra Huske 5 (plan.json) til ett lager per konto.
// Den gamle filen endres ikke. Den slettes først når de nye filene er lest og kontrollert, og det har gått en stund.
import type { Data, Task } from './plan.ts'
import { gammelId } from './sha.ts'
import { FARGER, GRENSE, LOKAL_INNBOKS, lik, tomtLager, type Lager, type Liste, type Oppgave, type Rep } from './modell.ts'

const REP: Record<string, Rep> = { dag: 'daily', uke: 'weekly', maned: 'monthly', ar: 'yearly' }
const DAG = /^\d{4}-\d\d-\d\d$/, TID = /^([01]\d|2[0-3]):[0-5]\d$/
const gyldig = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id)
const IKON: Record<string, string> = { case: 'jobb', home: 'hjem', heart: 'hjerte', bag: 'handle', lists: 'liste' }

/** Gjør en gammel oppgave om til den nye formen. Kalenderkoblingen og alt innhold følger med. */
export function oppgaveFra(t: Task, id: string, liste: string, pos: number): Oppgave {
  return {
    id, title: String(t.title ?? ''), note: String(t.note ?? ''), list: liste, section: null,
    due: DAG.test(t.day) ? t.day : null, time: DAG.test(t.day) && TID.test(t.time) ? t.time : null,
    rep: (t.repeat && REP[t.repeat]) || 'none', alarm: t.alert ? 0 : null, prio: 0, flag: !!t.flag, tags: [],
    subs: (t.steps ?? []).map((s, i) => ({ id: String(s.id || 's' + (i + 1)), n: String(s.title ?? ''), done: !!s.done })),
    link: null, done: !!t.done, doneAt: null, pos, snoozeUntil: null, ...(t.link ? { kal: t.link } : {}),
  }
}

/** Én gammel plan blir ett lager. Eksempler tas ikke med. */
export function planTilLager(d: Data): Lager {
  const eier = d.mirror?.owner
  const l = tomtLager(eier)
  l.vaner = d.habits ?? []
  if (d.syncing) l.syncing = d.syncing
  if (d.calendarDisabled) l.kalenderAv = true
  const liste = new Map<string, string>()
  l.list.push(...(d.lists ?? []).map((x, i): Liste => {
    // En liste som finnes på serveren, har samme ID i Huske 6 som før.
    const id = d.mirror?.lists[x.id] ?? (gyldig(x.id) ? x.id : gammelId('liste', (eier ?? '') + x.id))
    liste.set(x.id, id)
    return { id, name: String(x.name || 'Liste').slice(0, GRENSE.navn), icon: IKON[x.icon] ?? 'liste', color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : FARGER[i % FARGER.length], folder: null, pos: i + 1, sections: [], mine: true, ...(x.shared ? { shared: true } : {}) }
  }))
  const brukt = new Set<string>()
  const oppgaver = new Map<string, string>()
  for (const t of d.tasks ?? []) {
    if (t.example) continue
    let id = t.id.startsWith('kal-') ? t.id : gyldig(t.id) ? t.id : gammelId('oppgave', (eier ?? '') + t.id)
    while (brukt.has(id)) id = gammelId('dobbel', id)
    brukt.add(id)
    oppgaver.set(t.id, id)
    l.task.push(oppgaveFra(t, id, liste.get(t.list) ?? LOKAL_INNBOKS, l.task.length + 1))
  }
  if (d.mirror) {
    const m = d.mirror
    l.gammel = true
    l.mirror = {
      owner: m.owner,
      lists: Object.fromEntries(Object.entries(m.lists).map(([, server]) => [server, server])),
      // Slettede oppgaver beholdes i speilet, så slettingen fortsatt kan sendes.
      tasks: Object.fromEntries(Object.entries(m.tasks).map(([lokal, x]) => [oppgaver.get(lokal) ?? (gyldig(lokal) ? lokal : gammelId('oppgave', m.owner + lokal)), x])),
      ...(m.pending ? { pending: { ...m.pending, local: oppgaver.get(m.pending.local) ?? m.pending.local } } : {}),
    }
    // Den første listen er «Mine» på serveren. Den er innboksen i Huske 6.
    const mine = Object.keys(m.lists).length ? l.list.find((x) => x.id === m.lists[d.lists[0]?.id]) : undefined
    if (mine) {
      l.list = l.list.filter((x) => x.id !== LOKAL_INNBOKS)
      Object.assign(mine, { inbox: true, icon: 'inn', pos: 0 })
      l.task = l.task.map((t) => (t.list === LOKAL_INNBOKS ? { ...t, list: mine.id } : t))
    }
  }
  return l
}

/** Alle planene i filen: den aktive og de som var satt til side for andre kontoer. */
export function migrer(d: Data): Lager[] {
  const { parked = [], ...aktiv } = d
  const ut: Lager[] = []
  for (const x of [aktiv as Data, ...parked]) {
    const l = planTilLager(x)
    const fra = ut.find((y) => y.eier === l.eier)
    if (!fra) { ut.push(l); continue }
    // Samme eier to ganger skal ikke skje. Skjer det likevel, slås de sammen, så ingenting går tapt.
    for (const k of ['list', 'task'] as const) for (const p of l[k]) if (!fra[k].some((y) => y.id === p.id)) (fra[k] as unknown[]).push(p)
    fra.vaner = [...fra.vaner, ...l.vaner.filter((v) => !fra.vaner.some((y) => y.id === v.id))]
  }
  return ut
}

// ── filene ────────────────────────────────────────────────────────────────
/** Det lille lageret trenger av et filsystem. Feil i les() skal kastes, ikke skjules. */
export type Filer = {
  les(navn: string): string | undefined
  /** Skriver til en ny fil og bytter den inn til slutt, så et avbrudd aldri gir en halv fil. */
  skriv(navn: string, tekst: string): void
  slett(navn: string): void
}
export const MERKE = 'huske6.json'
const BEHOLD = 30 * 86400000
/** Filnavnet til en konto. Kontoen selv skal ikke stå i navnet. */
export const filnavn = (eier?: string) => (eier ? 'lager-' + gammelId('konto', eier) : 'lager-gjest') + '.json'

export function lesLager(f: Filer, eier?: string): Lager | undefined {
  const tekst = f.les(filnavn(eier))
  if (!tekst) return undefined
  const l = JSON.parse(tekst) as Lager
  if (l?.v !== 6 || !Array.isArray(l.task) || !Array.isArray(l.list) || (l.eier ?? undefined) !== eier) throw Error('Ugyldig lager')
  return { ...tomtLager(eier), ...l }
}

/** Kjøres ved hver start. Avbrytes den, begynner den på nytt neste gang, siden merket skrives til slutt. */
export function migrerFiler(f: Filer, nu = Date.now()): 'ny' | 'flyttet' | 'ferdig' {
  const merke = f.les(MERKE)
  if (merke) {
    const m = JSON.parse(merke) as { tid: number; filer: string[]; ryddet?: boolean }
    if (!m.ryddet && m.filer.length && nu - m.tid > BEHOLD) {
      for (const navn of m.filer) if (JSON.parse(f.les(navn) ?? 'null')?.v !== 6) return 'ferdig'
      f.slett('plan.json')
      f.slett('plan-forrige.json')
      f.slett('plan-ny.json')
      f.skriv(MERKE, JSON.stringify({ ...m, ryddet: true }))
    }
    return 'ferdig'
  }
  let d: Data | undefined, feil: unknown
  for (const navn of ['plan.json', 'plan-forrige.json']) {
    try {
      const tekst = f.les(navn)
      if (tekst) { d = JSON.parse(tekst); if (Array.isArray(d?.tasks)) break; d = undefined }
    } catch (e) { feil = e }
  }
  if (!d && feil) throw feil
  if (!d) {
    f.skriv(MERKE, JSON.stringify({ tid: nu, filer: [] }))
    return 'ny'
  }
  const lagre = migrer(d)
  for (const l of lagre) f.skriv(filnavn(l.eier), JSON.stringify(l))
  for (const l of lagre) if (!lik(JSON.parse(f.les(filnavn(l.eier)) ?? 'null'), l)) throw Error('Kunne ikke kontrollere de flyttede oppgavene')
  f.skriv(MERKE, JSON.stringify({ tid: nu, filer: lagre.map((l) => filnavn(l.eier)) }))
  return 'flyttet'
}
