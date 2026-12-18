import { dateKey, pad, when, type Data, type Row, type Task } from './plan.ts'
import { type Connection } from './calendar.ts'

export const scope = (c?: Connection | null) =>
  c?.account ? JSON.stringify([c.origin, c.account]) : undefined
export function visible(d: Data, owner?: string) {
  return d.tasks.filter((t) => !t.link || (t.link.owner === owner && !t.link.removed))
}
export function attach(t: Task, owner: string, uuid: string): Task {
  return { ...t, example: false, link: { owner, key: 'hk-' + uuid } }
}
export function removeTask(d: Data, id: string): Data {
  return {
    ...d,
    tasks: d.tasks.flatMap((t) =>
      t.id !== id
        ? [t]
        : t.link && !t.link.conflict
        ? [{ ...t, link: { ...t.link, removed: true } }]
        : []
    ),
  }
}
// Endret tidssone på en telefon skal ikke flytte avtalen for alle andre.
function instant(t: Task) {
  return t.link?.base && t.link.wall === t.day + 'T' + t.time ? t.link.base.at : when(t).getTime()
}
function equal(t: Task, r: Row) {
  return t.title.trim() === r.title && instant(t) === r.at && t.done === r.done
}
export function changes(d: Data, owner: string) {
  return d.tasks
    .flatMap((t) => {
      const l = t.link
      if (!l || l.owner !== owner || l.conflict || (!l.removed && l.base && equal(t, l.base))) return []
      return [
        {
          key: l.key,
          rev: l.base?.rev ?? null,
          remove: !!l.removed,
          at: instant(t),
          title: t.title.trim(),
          done: t.done,
        },
      ]
    })
    .slice(0, 100)
}
export function snapshot(body: any, account: string): Row[] {
  if (
    body?.version !== 1 ||
    body.complete !== true ||
    body.account !== account ||
    !Array.isArray(body.rows) ||
    !Array.isArray(body.rejected)
  )
    throw Error('Ufullstendig svar')
  const keys = new Set()
  for (const r of body.rows) {
    if (
      !r ||
      typeof r.key !== 'string' ||
      !r.key ||
      keys.has(r.key) ||
      typeof r.id !== 'string' ||
      !r.id ||
      typeof r.rev !== 'string' ||
      !r.rev ||
      typeof r.title !== 'string' ||
      !r.title ||
      typeof r.done !== 'boolean' ||
      !Number.isSafeInteger(r.at) ||
      !Number.isFinite(new Date(r.at).getTime())
    )
      throw Error('Ugyldig avtale')
    keys.add(r.key)
  }
  return body.rows
}
function importRow(r: Row, owner: string, list: string, old?: Task): Task {
  const time = new Date(r.at)
  const day = dateKey(time),
    clock = pad(time.getHours()) + ':' + pad(time.getMinutes())
  return {
    id: 'kal-' + r.key,
    list,
    note: '',
    flag: false,
    alert: false,
    ...old,
    day,
    time: clock,
    title: r.title,
    done: r.done,
    link: {
      owner,
      key: r.key,
      base: r,
      wall: day + 'T' + clock,
      ...(old?.link?.removed || old?.link?.blocked ? { blocked: true } : {}),
    },
  }
}
// Kalender har siste bekreftede versjon. Ta vare på avvikende lokale endringer som merkede kopier.
export function reconcile(
  d: Data,
  owner: string,
  rows: Row[],
  sent: ReturnType<typeof changes>,
  rejected: string[]
): Data {
  const remote = new Map(rows.map((r) => [r.key, r]))
  const batch = new Set(sent.map((c) => c.key))
  const tasks: Task[] = []
  for (const t of d.tasks) {
    const l = t.link
    if (!l || l.owner !== owner || l.conflict) {
      tasks.push(t)
      continue
    }
    const r = remote.get(l.key)
    const dirty = !l.base || !equal(t, l.base) || l.removed
    if (dirty && !batch.has(l.key)) {
      tasks.push(t)
      remote.delete(l.key)
      continue
    }
    remote.delete(l.key)
    if (l.removed && !r) continue
    if (r && (!dirty || equal(t, r) || !rejected.includes(l.key))) {
      tasks.push(importRow(r, owner, t.list, t))
      continue
    }
    if (!l.removed && (dirty || (!r && t.note.trim()))) {
      tasks.push({
        ...t,
        id: t.id + '-kopi-' + (l.base?.rev ?? 'ny'),
        flag: true,
        alert: false,
        link: { owner, key: l.key, conflict: true },
      })
    }
    if (r) tasks.push(importRow(r, owner, t.list, t))
  }
  const ids = new Set(d.tasks.map((t) => t.id))
  for (const r of remote.values()) {
    const t = importRow(r, owner, d.lists[0].id)
    while (ids.has(t.id)) t.id += '-ny'
    tasks.push(t)
  }
  return { ...d, tasks }
}
