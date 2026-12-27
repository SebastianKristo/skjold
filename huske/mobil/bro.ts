// Skjold Huske 6 · bro til den gamle formen (Data). Den gamle synken og Skjold Kalender bruker fortsatt den.
import type { Data, List, Repeat, Task } from './plan.ts'
import { oppgaveFra } from './migrer.ts'
import { FARGER, LOKAL_INNBOKS, innboks, lik, utfor, type Endring, type Lager, type Liste, type Oppgave } from './modell.ts'

const REPEAT: Record<string, Repeat> = { daily: 'dag', weekly: 'uke', monthly: 'maned', yearly: 'ar' }
export const tilTask = (t: Oppgave): Task => ({
  id: t.id, title: t.title, note: t.note, day: t.due ?? '', time: t.time ?? '', list: t.list, done: t.done, flag: t.flag,
  alert: t.alarm !== null, ...(REPEAT[t.rep] ? { repeat: REPEAT[t.rep] } : {}), ...(t.kal ? { link: t.kal } : {}),
})
export function tilData(l: Lager): Data {
  // Innboksen på telefonen finnes ikke på serveren. Oppgavene der havner i «Mine» når listen mangler.
  const lister = [...l.list].filter((x) => x.id !== LOKAL_INNBOKS || !l.mirror).sort((a, b) => Number(!!b.inbox) - Number(!!a.inbox) || a.pos - b.pos)
  return {
    lists: lister.map((x): List => ({ id: x.id, name: x.name, color: x.color, icon: x.icon ?? 'liste', shared: !!x.shared })),
    tasks: l.task.map(tilTask),
    ...(l.mirror ? { mirror: l.mirror } : {}), ...(l.syncing ? { syncing: l.syncing } : {}), ...(l.kalenderAv ? { calendarDisabled: true } : {}),
  }
}
/** Tar inn det den gamle koden har endret. Felt den ikke kjenner (mapper, etiketter, prioritet …), beholdes. */
export function fraData(l: Lager, d: Data): Lager {
  const forr = new Map(tilData(l).tasks.map((t) => [t.id, t]))
  const gamle = new Map(l.task.map((t) => [t.id, t]))
  let ut = l
  if (l.gammel && d.mirror) {
    const inn = d.lists[0]?.id
    const lister = d.lists.map((x, i): Liste => {
      const g = l.list.find((y) => y.id === x.id)
      return { icon: x.id === inn ? 'inn' : 'liste', folder: null, sections: [], pos: i, ...g, id: x.id, name: x.name, color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : (g?.color ?? FARGER[0]), shared: !!x.shared, mine: g?.mine ?? !x.shared, inbox: x.id === inn }
    })
    ut = { ...ut, mirror: d.mirror, list: lister.length ? lister : l.list }
  }
  const finnes = new Set(ut.list.map((x) => x.id))
  const endringer: Endring[] = []
  const kal = new Map<string, Task['link']>()
  for (const t of d.tasks) {
    const g = gamle.get(t.id), f = forr.get(t.id)
    const liste = finnes.has(t.list) ? t.list : innboks(ut).id
    if (!g || !f) {
      const { id, ...ny } = oppgaveFra(t, t.id, liste, ut.task.length + endringer.length + 1)
      endringer.push({ kind: 'task', id, ny })
      continue
    }
    const set: Record<string, unknown> = {}
    if (t.title !== f.title) set.title = t.title
    if (t.note !== f.note) set.note = t.note
    if (t.day !== f.day) set.due = t.day || null
    if (t.time !== f.time) set.time = t.time || null
    if (liste !== g.list) set.list = liste
    if (t.done !== f.done) Object.assign(set, { done: t.done, doneAt: t.done ? Date.now() : null })
    if (t.flag !== f.flag) set.flag = t.flag
    if (t.alert !== f.alert) set.alarm = t.alert ? 0 : null
    if (!lik(t.link, f.link)) kal.set(t.id, t.link)
    if (Object.keys(set).length) endringer.push({ kind: 'task', id: t.id, set })
  }
  const naa = new Set(d.tasks.map((t) => t.id))
  // Kalender har bekreftet slettingen. Da skal posten helt bort.
  const borte = new Set(l.task.filter((t) => !naa.has(t.id)).map((t) => t.id))
  for (const id of borte) if (!gamle.get(id)?.kal?.removed) endringer.push({ kind: 'task', id, slett: true })
  ut = utfor(ut, endringer).lager
  return {
    ...ut,
    task: ut.task.filter((t) => !borte.has(t.id)).map((t) => {
      if (!kal.has(t.id)) return t
      const { kal: _, ...uten } = t
      const link = kal.get(t.id)
      return link ? { ...uten, kal: link } : uten
    }),
  }
}
