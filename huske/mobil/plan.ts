export type List = { shared?: boolean; id: string; name: string; color: string; icon: string }
export type Row = { id: string; key: string; title: string; at: number; done: boolean; rev: string }
export type Link = {
  owner: string
  key: string
  base?: Row
  wall?: string
  blocked?: boolean
  removed?: boolean
  conflict?: boolean
}
export type Task = {
  link?: Link
  id: string
  title: string
  note: string
  day: string
  time: string
  list: string
  done: boolean
  flag: boolean
  alert: boolean
  example?: boolean
  /** Deloppgaver og gjentakelse lagres på enheten. Huske-serveren kjenner dem ikke ennå. */
  steps?: Step[]
  repeat?: Repeat
}
export type Step = { id: string; title: string; done: boolean }
export type Repeat = 'dag' | 'uke' | 'maned' | 'ar'
export const gjentak: Record<Repeat, string> = { dag: 'Hver dag', uke: 'Hver uke', maned: 'Hver måned', ar: 'Hvert år' }

/** Neste forekomst av en påminnelse som gjentas. Uten dato eller gjentakelse finnes ingen. */
export function neste(t: Task, id: string): Task | null {
  if (!t.repeat || !t.day) return null
  const d = new Date(t.day + 'T12:00:00')
  if (Number.isNaN(d.getTime())) return null
  if (t.repeat === 'dag') d.setDate(d.getDate() + 1)
  else if (t.repeat === 'uke') d.setDate(d.getDate() + 7)
  else {
    const dato = d.getDate()
    d.setDate(1)
    if (t.repeat === 'maned') d.setMonth(d.getMonth() + 1)
    else d.setFullYear(d.getFullYear() + 1)
    // 31. januar gjentas 28. eller 29. februar.
    d.setDate(Math.min(dato, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
  const { link: _, ...uten } = t
  return { ...uten, id, day, done: false, example: false, steps: t.steps?.map((s) => ({ ...s, done: false })) }
}

/** Hvordan en liste vises. */
export type Visning = { sortering?: 'egen' | 'dato' | 'prioritet' | 'navn'; kolonner?: boolean; fullforte?: boolean; lukket?: string[] }
/** Valgene i Innstillinger. De gjelder enheten og følger ikke kontoen. */
export type Valg = {
  utseende: 'system' | 'lys' | 'mork'
  liste: string
  haptikk: boolean
  /** Varsler på telefonen, vanlig varsel (minutter før, null er av) og klokkeslettet for oppgaver uten tid. */
  varsler: boolean
  varsel: number | null
  heldag: string
  /** Vis oppgaven i varselet. Av betyr bare «Du har en påminnelse.» */
  varselTekst: boolean
  /** Velkomsten er ferdig. */
  ferdig: boolean
  visning: Record<string, Visning>
}
export const standardValg: Valg = { utseende: 'system', liste: '', haptikk: true, varsler: true, varsel: 0, heldag: '09:00', varselTekst: true, ferdig: false, visning: {} }
export const VARSLER: [number | null, string][] = [[null, 'Ikke'], [0, 'Når det skjer'], [10, '10 min før'], [30, '30 min før'], [60, '1 time før'], [1440, '1 dag før']]
export const varselNavn = (v: number | null) =>
  VARSLER.find(([x]) => x === v)?.[1] ?? (v! % 1440 === 0 ? v! / 1440 + ' dager før' : v! % 60 === 0 ? v! / 60 + ' timer før' : v + ' min før')
export function tolkValg(x: unknown): Valg {
  const v = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  return {
    utseende: v.utseende === 'lys' || v.utseende === 'mork' ? v.utseende : 'system',
    liste: typeof v.liste === 'string' ? v.liste.slice(0, 80) : '',
    haptikk: v.haptikk !== false,
    varsler: v.varsler !== false,
    varsel: v.varsel === null || (Number.isInteger(v.varsel) && (v.varsel as number) >= 0 && (v.varsel as number) <= 43200) ? (v.varsel as number | null) : 0,
    heldag: typeof v.heldag === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.heldag) ? v.heldag : '09:00',
    varselTekst: v.varselTekst !== false,
    ferdig: v.ferdig === true,
    visning: v.visning && typeof v.visning === 'object' && !Array.isArray(v.visning) ? (v.visning as Record<string, Visning>) : {},
  }
}
export type Habit = { id: string; title: string; start: string; dates: string[] }
export type Data = {
  mirror?: import('./huskeSync').Mirror
  parked?: Data[]
  calendarDisabled?: boolean
  setupDone?: boolean
  habits?: Habit[]
  lists: List[]
  tasks: Task[]
  syncing?: string
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const dateKey = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const asDate = (key: string) => new Date(key + 'T12:00:00')
export function shift(key: string, n: number) {
  const d = asDate(key)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}
export const monday = (key: string) => shift(key, -((asDate(key).getDay() + 6) % 7))
export function monthGrid(key: string) {
  const first = monday(key.slice(0, 8) + '01')
  return Array.from({ length: 42 }, (_, i) => shift(first, i))
}
export function when(t: Task) {
  return new Date(t.day + 'T' + t.time + ':00')
}
export function valid(t: Task) {
  const d = when(t)
  return (
    Boolean(t.title.trim()) &&
    dateKey(d) === t.day &&
    pad(d.getHours()) + ':' + pad(d.getMinutes()) === t.time
  )
}
export function alarms(tasks: Task[], now: number) {
  return tasks.filter((t) => !t.done && t.alert && when(t).getTime() > now).sort(order)
}
export function order(a: Task, b: Task) {
  return (a.day + a.time).localeCompare(b.day + b.time)
}
export function postpone(t: Task, now: number) {
  const d = new Date(Math.max(now, when(t).getTime()) + 600000)
  return { ...t, done: false, day: dateKey(d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) }
}
export const colors = ['#B6A1FC', '#91D9B6', '#F2A283', '#86BFFC', '#F0C46A', '#EE95C0']
export function markHabit(h: Habit, date: string, today: string) {
  if (date < h.start || date > today || dateKey(asDate(date)) !== date) return h
  return {
    ...h,
    dates: h.dates.includes(date) ? h.dates.filter((d) => d !== date) : [...h.dates, date].sort(),
  }
}
export function streak(h: Habit, today: string) {
  const dates = new Set(h.dates)
  let day = dates.has(today) ? today : shift(today, -1)
  let total = 0
  while (day >= h.start && dates.has(day)) {
    total++
    day = shift(day, -1)
  }
  return total
}
