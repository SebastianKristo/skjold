// Skjold Huske 6 · datamodellen på telefonen. Ren kode uten React og uten lagring, så alt kan testes i Node.
// Feltnavnene er de samme som i synken (docs/KONTRAKT6.md). Alle endringer går gjennom utfor(), som også
// legger dem i køen til serveren og gir tilbake det som trengs for å angre.
import { neste, naa as tidNaa, type Gjentakelse } from './felles/tolk.js'
import { nesteId } from './sha.ts'

export type Slag = 'folder' | 'list' | 'task' | 'smart' | 'comment' | 'file'
export type Rep = 'none' | Gjentakelse
type Post = { id: string; rev?: number; /** Teksten serveren ga da den avviste en endring. */ feil?: string; avvist?: { set: Record<string, unknown>; was?: Record<string, unknown> } }
export type Mappe = Post & { name: string; pos: number }
export type Seksjon = { id: string; n: string }
export type Liste = Post & {
  name: string
  icon: string | null
  color: string
  folder: string | null
  pos: number
  sections: Seksjon[]
  inbox?: boolean
  mine?: boolean
  shared?: boolean
  members?: { id: string; name: string }[]
}
export type Del = { id: string; n: string; done: boolean }
/** Koblingen til Skjold Kalender (samme form som i plan.ts). Finnes bare på telefonen. */
export type Kal = import('./plan.ts').Link
export type Oppgave = Post & {
  title: string
  note: string
  list: string
  section: string | null
  due: string | null
  time: string | null
  rep: Rep
  alarm: number | null
  prio: number
  flag: boolean
  tags: string[]
  subs: Del[]
  link: string | null
  done: boolean
  doneAt: number | null
  pos: number
  snoozeUntil: number | null
  created?: number
  by?: string
  kal?: Kal
}
export type Regler = { tag?: string; minPrio?: number; flag?: boolean; days?: number }
export type Smart = Post & { name: string; rules: Regler; pos: number }
export type Kommentar = Post & { task: string; text: string; by?: string; byName?: string; mine?: boolean; created?: number; edited?: number | null }
export type Vedlegg = Post & {
  task: string
  name: string
  mime?: string
  size?: number
  created?: number
  mine?: boolean
  /** Navnet på filen på telefonen. `venter` betyr at den ikke er sendt ennå. */
  lokal?: string
  venter?: boolean
}
export type Poster = { folder: Mappe; list: Liste; task: Oppgave; smart: Smart; comment: Kommentar; file: Vedlegg }
export type Op = {
  op: string
  kind: Slag
  id: string
  base?: number
  set?: Record<string, unknown>
  was?: Record<string, unknown>
  delete?: true
  revive?: true
  /** Satt når operasjonen er forsøkt sendt. Da må den ikke endres, siden serveren kan ha tatt imot den. */
  sendt?: true
}
export type Konflikt = { kind: Slag; id: string; navn: string; art: 'felt' | 'sletting' | 'borte'; felt?: Record<string, { mine: unknown; theirs: unknown }>; post?: Record<string, unknown> }
export type Vane = import('./plan.ts').Habit
/** Alt som hører til én konto (eller til gjesten, uten eier). Hver konto har sin egen fil. */
export type Lager = {
  v: 6
  eier?: string
  bruker?: { id: string; name: string }
  rev: number
  folder: Mappe[]
  list: Liste[]
  task: Oppgave[]
  smart: Smart[]
  comment: Kommentar[]
  file: Vedlegg[]
  vaner: Vane[]
  ko: Op[]
  konflikter: Konflikt[]
  /** Serveren har ikke /v6. Da brukes den gamle synken, og køen er tom. */
  gammel?: boolean
  mirror?: import('./huskeSync.ts').Mirror
  syncing?: string
  kalenderAv?: boolean
  spurt?: boolean
}
export type Endring =
  | { kind: Slag; id: string; ny: Record<string, unknown> }
  | { kind: Slag; id: string; set: Record<string, unknown> }
  | { kind: Slag; id: string; slett: true }

export const SLAG: Slag[] = ['folder', 'list', 'task', 'smart', 'comment', 'file']
export const FELT: Record<Slag, string[]> = {
  folder: ['name', 'pos'],
  list: ['name', 'icon', 'color', 'folder', 'pos', 'sections'],
  task: ['title', 'note', 'list', 'section', 'due', 'time', 'rep', 'alarm', 'prio', 'flag', 'tags', 'subs', 'link', 'done', 'doneAt', 'pos', 'snoozeUntil'],
  smart: ['name', 'rules', 'pos'],
  comment: ['task', 'text'],
  file: ['name'],
}
export const LOKAL_INNBOKS = 'innboks-lokal'
export const FARGER = ['#4A66FF', '#E5533D', '#2F9E6E', '#B65FCF', '#D98A00', '#0F8FA8', '#D6457F', '#6B7280']
export const GRENSE = { tittel: 200, notat: 2000, navn: 60, kommentar: 2000, fil: 10 * 1024 * 1024, filer: 20, deler: 50, etiketter: 20 }

/** UUID uten avhengigheter. crypto finnes i Node og nettleseren, og settes av expo-crypto på telefonen. */
let lagId = () => (globalThis as { crypto?: { randomUUID(): string } }).crypto!.randomUUID()
export const nyId = () => lagId()
export const brukId = (f: () => string) => { lagId = f }

export function tomtLager(eier?: string): Lager {
  return {
    v: 6, ...(eier ? { eier } : {}), rev: 0, folder: [], task: [], smart: [], comment: [], file: [], vaner: [], ko: [], konflikter: [],
    list: [{ id: LOKAL_INNBOKS, name: 'Innboks', icon: 'inn', color: FARGER[0], folder: null, pos: 0, sections: [], inbox: true, mine: true }],
  }
}
export const lik = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
export const innboks = (l: Lager) => l.list.find((x) => x.inbox) ?? l.list[0]
export const finn = <K extends Slag>(l: Lager, kind: K, id: string | null | undefined) =>
  (l[kind] as Poster[K][]).find((x) => x.id === id)

export const oppgaveStandard = (l: Lager): Omit<Oppgave, 'id'> => ({
  title: '', note: '', list: innboks(l).id, section: null, due: null, time: null, rep: 'none', alarm: 0, prio: 0, flag: false,
  tags: [], subs: [], link: null, done: false, doneAt: null, pos: 0, snoozeUntil: null,
})
const standard: Record<Slag, (l: Lager) => object> = {
  task: oppgaveStandard,
  list: (l) => ({ name: '', icon: 'liste', color: FARGER[l.list.length % FARGER.length], folder: null, pos: 0, sections: [], mine: true }),
  folder: () => ({ name: '', pos: 0 }),
  smart: () => ({ name: '', rules: {}, pos: 0 }),
  comment: () => ({ task: '', text: '', mine: true }),
  file: () => ({ task: '', name: '', mine: true }),
}
export const nestePos = (a: { pos: number }[]) => a.reduce((m, x) => Math.max(m, x.pos), 0) + 1

/** Bare feltene serveren kjenner. */
export function feltene(kind: Slag, post: object) {
  const p = post as Record<string, unknown>
  return Object.fromEntries(FELT[kind].filter((k) => p[k] !== undefined).map((k) => [k, p[k]]))
}
const iKalender = (kind: Slag, post?: object) => kind === 'task' && !!post && (post as Oppgave).id.startsWith('kal-')

/** Legger en operasjon i køen. Den slås sammen med en usendt endring av samme post. */
function koe(ko: Op[], op: Omit<Op, 'op'>): Op[] {
  if (op.set && !op.revive) {
    for (let i = ko.length - 1; i >= 0; i--) {
      const f = ko[i]
      // Rekkefølgen rundt lister og mapper må beholdes: oppgaven kan peke på en som er laget eller slettet i mellomtiden.
      if (op.kind === 'task' && (f.kind === 'list' || f.kind === 'folder')) break
      if (op.kind === 'list' && f.kind === 'folder') break
      if (f.kind !== op.kind || f.id !== op.id) continue
      if (f.sendt || f.delete || !f.set) break
      const was = { ...op.was, ...f.was }
      const set = { ...f.set, ...op.set }
      const nyopprettet = f.revive || (!f.was && f.base === undefined)
      if (!nyopprettet)
        for (const k of Object.keys(set)) if (k in was && lik(set[k], was[k])) { delete set[k]; delete was[k] }
      const rest = [...ko]
      if (!Object.keys(set).length) { rest.splice(i, 1); return rest }
      rest[i] = { ...f, set, ...(nyopprettet ? {} : { was }) }
      return rest
    }
  }
  return [...ko, { op: nyId(), ...op }]
}

export type Angre = { for: Partial<Record<Slag, object[]>>; etter: Partial<Record<Slag, object[]>> }
/**
 * Utfører endringene samlet. `stille` brukes når serveren selv følger opp (mappen er slettet, så listene er frie).
 * Svaret har nytt lager og det som skal til for å angre.
 */
export function utfor(l: Lager, endringer: Endring[], { uten = false }: { uten?: boolean } = {}): { lager: Lager; angre: Angre } {
  const ut: Lager = { ...l }
  const skrivKo = !!l.eier && !l.gammel && !uten
  const forr = new Map<string, { kind: Slag; post?: object }>()
  const husk = (kind: Slag, id: string, post?: object) => {
    if (!forr.has(kind + ':' + id)) forr.set(kind + ':' + id, { kind, post })
  }
  const legg = (kind: Slag, f: (a: any[]) => any[]) => { (ut as any)[kind] = f(ut[kind] as any[]) }
  for (const e of endringer) {
    const naa = finn(ut, e.kind, e.id) as (Record<string, unknown> & Post) | undefined
    if ('ny' in e) {
      if (naa) continue
      husk(e.kind, e.id)
      const post = { ...standard[e.kind](ut), ...e.ny, id: e.id } as Record<string, unknown> & Post
      if (e.kind === 'task' && post.created === undefined) post.created = Date.now()
      if (e.kind === 'comment' && post.created === undefined) post.created = Date.now()
      legg(e.kind, (a) => [...a, post])
      // Vedlegg sendes med egen rute, ikke gjennom køen.
      if (skrivKo && e.kind !== 'file' && !iKalender(e.kind, post)) ut.ko = koe(ut.ko, { kind: e.kind, id: e.id, set: feltene(e.kind, post) })
    } else if ('set' in e) {
      if (!naa) continue
      const set = Object.fromEntries(Object.entries(e.set).filter(([k, v]) => !lik(naa[k], v)))
      if (!Object.keys(set).length) continue
      husk(e.kind, e.id, naa)
      const post = { ...naa, ...set }
      const avvist = naa.avvist
      delete post.feil
      delete post.avvist
      legg(e.kind, (a) => a.map((x) => (x === naa ? post : x)))
      const delt = feltene(e.kind, set)
      if (skrivKo && avvist && Object.keys(delt).length) {
        // Serveren godtok ikke forrige versjon. Send det den mangler, sammen med rettelsen.
        const alt = feltene(e.kind, post)
        ut.ko = koe(ut.ko, avvist.was
          ? { kind: e.kind, id: e.id, base: naa.rev, set: { ...feltene(e.kind, avvist.set), ...delt }, was: { ...Object.fromEntries(Object.keys(delt).map((k) => [k, naa[k] ?? null])), ...avvist.was } }
          : { kind: e.kind, id: e.id, set: alt })
      } else if (skrivKo && Object.keys(delt).length && !iKalender(e.kind, naa))
        ut.ko = koe(ut.ko, { kind: e.kind, id: e.id, base: naa.rev, set: delt, was: Object.fromEntries(Object.keys(delt).map((k) => [k, naa[k] ?? null])) })
    } else if (naa) {
      husk(e.kind, e.id, naa)
      if (e.kind === 'folder')
        for (const x of ut.list.filter((x) => x.folder === e.id)) {
          husk('list', x.id, x)
          ut.list = ut.list.map((y) => (y === x ? { ...x, folder: null } : y))
        }
      if (e.kind === 'list') {
        const inn = innboks(ut)
        if (inn.id === e.id) { forr.delete('list:' + e.id); continue }
        for (const x of ut.task.filter((x) => x.list === e.id)) {
          husk('task', x.id, x)
          ut.task = ut.task.map((y) => (y === x ? { ...x, list: inn.id, section: null } : y))
          if (skrivKo && !iKalender('task', x)) ut.ko = koe(ut.ko, { kind: 'task', id: x.id, base: x.rev, set: { list: inn.id, section: null }, was: { list: x.list, section: x.section } })
        }
      }
      if (e.kind === 'task')
        for (const k of ['comment', 'file'] as const)
          for (const x of ut[k].filter((x) => x.task === e.id)) {
            husk(k, x.id, x)
            legg(k, (a) => a.filter((y) => y !== x))
          }
      const kal = e.kind === 'task' ? (naa as unknown as Oppgave).kal : undefined
      // En oppgave som også er i Kalender, må huskes til Kalender har fått vite at den er slettet.
      if (kal && !kal.conflict && !kal.removed) legg('task', (a) => a.map((x) => (x === naa ? { ...x, kal: { ...kal, removed: true } } : x)))
      else legg(e.kind, (a) => a.filter((x) => x !== naa))
      if (skrivKo && !iKalender(e.kind, naa) && !(e.kind === 'file' && (naa as unknown as Vedlegg).venter)) ut.ko = koe(ut.ko, { kind: e.kind, id: e.id, base: naa.rev, delete: true })
    }
  }
  const angre: Angre = { for: {}, etter: {} }
  for (const [n, { kind, post }] of forr) {
    const id = n.slice(kind.length + 1), etter = finn(ut, kind, id)
    if (post) (angre.for[kind] ??= []).push(post)
    if (etter) (angre.etter[kind] ??= []).push(etter)
  }
  return { lager: ut, angre }
}

/** Angrer en handling. Bare feltene handlingen endret, settes tilbake. Senere endringer av andre felt beholdes. */
export function angre(l: Lager, a: Angre): Lager {
  let ut = l
  const tilbake: { kind: Slag; post: Post }[] = []
  const endringer: Endring[] = []
  for (const kind of SLAG) {
    const forr = (a.for[kind] ?? []) as Post[], etter = (a.etter[kind] ?? []) as Post[]
    for (const e of etter) if (!forr.some((f) => f.id === e.id) && finn(ut, kind, e.id)) endringer.push({ kind, id: e.id, slett: true })
    for (const f of forr) {
      const naa = finn(ut, kind, f.id) as unknown as Record<string, unknown> | undefined
      const e = etter.find((x) => x.id === f.id) as unknown as Record<string, unknown> | undefined
      const slettetIKalender = !!(naa as { kal?: Kal } | undefined)?.kal?.removed && !(f as Oppgave).kal?.removed
      if (!naa || slettetIKalender) tilbake.push({ kind, post: f })
      else if (e) {
        const g = f as unknown as Record<string, unknown>
        const set = Object.fromEntries([...new Set([...Object.keys(g), ...Object.keys(e)])]
          .filter((k) => k !== 'rev' && k !== 'id' && k !== 'feil' && k !== 'avvist' && k !== 'kal' && !lik(g[k], e[k])).map((k) => [k, g[k] ?? null]))
        if (Object.keys(set).length) endringer.push({ kind, id: f.id, set })
      }
    }
  }
  // Legg tilbake det slettede først: mapper, så lister, så oppgaver med kommentarer og vedlegg.
  for (const { kind, post } of tilbake) {
    ut = { ...ut, [kind]: [...(ut[kind] as Post[]).filter((x) => x.id !== post.id), post] }
    const medOppgaven = (kind === 'comment' || kind === 'file') && tilbake.some((x) => x.kind === 'task' && x.post.id === (post as Kommentar).task)
    if (ut.eier && !ut.gammel && !medOppgaven && !iKalender(kind, post) && !(kind === 'file' && (post as Vedlegg).venter)) {
      const siste = ut.ko.length ? ut.ko[ut.ko.length - 1] : undefined
      // Er slettingen ikke sendt, trekkes den bare tilbake.
      if (siste && siste.kind === kind && siste.id === post.id && siste.delete && !siste.sendt) ut = { ...ut, ko: ut.ko.slice(0, -1) }
      else ut = { ...ut, ko: [...ut.ko, { op: nyId(), kind, id: post.id, revive: true, set: feltene(kind, post) }] }
    }
  }
  // Serveren legger listene tilbake i mappen selv.
  const mappene = new Set(tilbake.filter((x) => x.kind === 'folder').map((x) => x.post.id))
  const stille = endringer.filter((e) => 'set' in e && e.kind === 'list' && mappene.has(e.set.folder as string))
  ut = utfor(ut, stille, { uten: true }).lager
  return utfor(ut, endringer.filter((e) => !stille.includes(e))).lager
}

// ── handlinger ─────────────────────────────────────────────────────────────
/** Fullfører, og lager neste forekomst når oppgaven gjentas. Den neste er alltid etter i dag. */
export function fullfor(l: Lager, ider: string[], nu = Date.now()): Endring[] {
  const idag = tidNaa(new Date(nu)).idag
  return ider.flatMap((id): Endring[] => {
    const t = finn(l, 'task', id)
    if (!t || t.done) return []
    const ut: Endring[] = [{ kind: 'task', id, set: { done: true, doneAt: nu, snoozeUntil: null } }]
    if (t.rep !== 'none' && t.due) {
      const anker = Number(t.due.slice(8))
      let dag = neste(t.due, t.rep, anker)
      while (dag && dag <= idag) dag = neste(dag, t.rep, anker)
      const ny = nesteId(id)
      if (dag && !finn(l, 'task', ny))
        ut.push({ kind: 'task', id: ny, ny: { ...feltene('task', t), due: dag, done: false, doneAt: null, snoozeUntil: null, subs: t.subs.map((s) => ({ ...s, done: false })) } })
    }
    return ut
  })
}
/** Åpnes en fullført gjentakelse igjen, blir den en enkeltoppgave. Den neste er alt laget. */
export function aapne(l: Lager, id: string): Endring[] {
  const t = finn(l, 'task', id)
  if (!t?.done) return []
  return [{ kind: 'task', id, set: { done: false, doneAt: null, ...(t.rep !== 'none' ? { rep: 'none' } : {}) } }]
}
export function utsett(l: Lager, id: string, minutter: number, nu = Date.now()): Endring[] {
  const t = finn(l, 'task', id)
  return t && !t.done ? [{ kind: 'task', id, set: { snoozeUntil: nu + minutter * 60000 } }] : []
}
export function slettListe(l: Lager, id: string, medOppgaver: boolean, til?: string): Endring[] {
  const liste = finn(l, 'list', id)
  if (!liste || liste.inbox) return []
  return [
    ...l.task.filter((t) => t.list === id && !t.kal?.removed).map((t): Endring =>
      medOppgaver ? { kind: 'task', id: t.id, slett: true } : { kind: 'task', id: t.id, set: { list: til ?? innboks(l).id, section: null } }),
    { kind: 'list', id, slett: true },
  ]
}

// ── utvalg og sortering ────────────────────────────────────────────────────
export const minutt = (t: string | null) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null)
export const klokke = (m: number) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
/** Oppgavene som skal vises. Kalenderoppgaver fra en annen konto er skjult. */
export const synlige = (l: Lager, kalender?: string) => l.task.filter((t) => !t.kal || (t.kal.owner === kalender && !t.kal.removed))
export const etterTid = (a: Oppgave, b: Oppgave) =>
  (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || b.prio - a.prio || a.pos - b.pos || (a.created ?? 0) - (b.created ?? 0)
export type Sortering = 'egen' | 'dato' | 'prioritet' | 'navn'
export function sorter(a: Oppgave[], s: Sortering) {
  const b = [...a]
  if (s === 'dato') return b.sort(etterTid)
  if (s === 'prioritet') return b.sort((x, y) => y.prio - x.prio || etterTid(x, y))
  if (s === 'navn') return b.sort((x, y) => x.title.localeCompare(y.title, 'nb'))
  return b.sort((x, y) => x.pos - y.pos || (x.created ?? 0) - (y.created ?? 0))
}
export const listerI = (l: Lager, mappe: string | null) =>
  l.list.filter((x) => (mappe ? x.folder === mappe : !x.inbox && !finn(l, 'folder', x.folder))).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name, 'nb'))
export const mapper = (l: Lager) => [...l.folder].sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name, 'nb'))
/** «Mappe › Liste» der listen ligger i en mappe. */
export function sti(l: Lager, id: string) {
  const liste = finn(l, 'list', id), mappe = finn(l, 'folder', liste?.folder)
  return (mappe ? mappe.name + ' › ' : '') + (liste?.name ?? 'Innboks')
}
export function iSmart(t: Oppgave, r: Regler, idag: string, pluss: (d: string, n: number) => string) {
  return !t.done && (!r.tag || t.tags.includes(r.tag)) && (!r.minPrio || t.prio >= r.minPrio) && (!r.flag || t.flag) &&
    (r.days == null || (!!t.due && t.due <= pluss(idag, r.days)))
}
const flat = (s: string) => s.normalize('NFC').toLocaleLowerCase('nb')
/** Alle ordene må finnes i tittel, notat, etiketter, deloppgaver, listen eller mappen. */
export function sok(l: Lager, oppgaver: Oppgave[], ord: string) {
  const deler = flat(ord).split(/\s+/).filter(Boolean)
  if (!deler.length) return []
  return oppgaver.filter((t) => {
    const s = flat([t.title, t.note, ...t.tags.map((x) => '#' + x), ...t.subs.map((x) => x.n), sti(l, t.list)].join(' '))
    return deler.every((d) => s.includes(d))
  })
}
export const etiketter = (oppgaver: Oppgave[]) => {
  const n = new Map<string, number>()
  for (const t of oppgaver) if (!t.done) for (const e of t.tags) n.set(e, (n.get(e) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).map(([navn, antall]) => ({ navn, antall }))
}
/** Lenken må være http eller https. Ellers tas den ikke imot. */
export function renLenke(s: string) {
  const v = s.trim()
  if (!v) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username && !u.password ? u.toString() : undefined
  } catch {
    return undefined
  }
}
