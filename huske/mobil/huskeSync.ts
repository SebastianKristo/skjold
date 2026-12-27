import { request, type Connection } from './calendar.ts'
import { type Data, type List, type Task } from './plan.ts'
import { scope } from './reconcile.ts'

type Fields = Pick<Task, 'title' | 'note' | 'list' | 'done' | 'flag' | 'day' | 'time'>
type Base = { id: number; fields: Fields; updated: number }
export type Mirror = {
  owner: string
  lists: Record<string, string>
  tasks: Record<string, Base>
  pending?: { local: string; fields: Fields; before: number[] }
}
type RemoteList = {
  id: string
  name: string
  color: string
  mine: boolean
  private: boolean
  kind?: string
}
const fields = (t: Fields): Fields => ({
  title: t.title.trim(),
  note: t.note.trim(),
  list: t.list,
  done: t.done,
  flag: t.flag,
  day: t.day,
  time: t.time,
})
const same = (a: Fields, b: Fields) => JSON.stringify(fields(a)) === JSON.stringify(fields(b))
const norm = (name: string) => name.trim().normalize('NFC').toLowerCase()
const eligible = (t: Task) => !t.example && !t.id.startsWith('kal-') && !t.link?.removed
const fresh = (): Data => ({ lists: [{ id: '0', name: 'Innboks', color: '#4A66FF', icon: 'lists' }], tasks: [], setupDone: true })

// Bytt hele planen ved kontobytte. Bare en lokal plan uten eier kan innlemmes.
export function switchPlan(data: Data, owner?: string): Data {
  if (data.mirror?.owner === owner) return data
  const { parked = [], ...current } = data
  const saved = parked.find((d) => d.mirror?.owner === owner)
  const rest = parked.filter((d) => d !== saved)
  if (saved && owner && !current.mirror) {
    // Ta også med nye lokale oppgaver laget mellom utlogging og ny innlogging.
    const lists = [...saved.lists]
    const ids = new Map<string, string>()
    for (const l of current.lists) {
      if (/^[0-3]$/.test(l.id) && !current.tasks.some((t) => !t.example && t.list === l.id)) continue
      const found = lists.find((x) => !x.shared && norm(x.name) === norm(l.name))
      let id = found?.id ?? 'lokal-' + l.id
      if (!found) {
        while (lists.some((x) => x.id === id)) id += '-ny'
        lists.push({ ...l, id })
      }
      ids.set(l.id, id)
    }
    const tasks = current.tasks
      .filter((t) => !t.example)
      .map((t) => ({ ...t, list: ids.get(t.list) ?? lists[0].id }))
    return {
      ...saved,
      parked: rest,
      lists,
      tasks: [...saved.tasks, ...tasks],
      habits: [...(saved.habits ?? []), ...(current.habits ?? [])],
    }
  }
  const migrate = owner && !current.mirror && !saved
  if (!migrate) rest.push(current)
  if (!owner) return { ...(saved ?? fresh()), parked: rest }
  if (saved) return { ...saved, parked: rest }
  const plan = migrate ? current : fresh()
  return {
    ...plan,
    tasks: plan.tasks.filter((t) => !t.example),
    parked: rest,
    mirror: { owner, lists: {}, tasks: {} },
  }
}

function row(r: any): Base {
  if (
    !Number.isSafeInteger(r?.id) ||
    r.id <= 0 ||
    typeof r.title !== 'string' ||
    typeof r.done !== 'boolean' ||
    typeof r.flag !== 'boolean' ||
    typeof r.note !== 'string' ||
    typeof r.updatedAt !== 'number' ||
    (r.list != null && typeof r.list !== 'string') ||
    (r.due != null && !/^\d{4}-\d\d-\d\d$/.test(r.due)) ||
    (r.time != null && !/^\d\d:\d\d$/.test(r.time))
  )
    throw Error('Ugyldig oppgave')
  return {
    id: r.id,
    updated: r.updatedAt,
    fields: fields({ ...r, day: r.due ?? '', time: r.time ?? '', list: r.list ?? '' }),
  }
}
function payload(f: Partial<Fields>) {
  const { day, time, ...other } = f
  return {
    ...other,
    ...(day !== undefined && { due: day || null }),
    ...(time !== undefined && { time: time || null }),
  }
}
function checkedList(l: any): RemoteList {
  if (
    !l ||
    typeof l.id !== 'string' ||
    !l.id ||
    typeof l.name !== 'string' ||
    typeof l.color !== 'string'
  )
    throw Error('Ugyldig liste')
  return l
}
export async function exchangeHuske(
  c: Connection,
  read: () => Data | undefined,
  save: (d: Data) => void,
  signal?: AbortSignal
) {
  const source = read()
  const owner = scope(c)
  if (!owner || !source?.mirror || source.mirror.owner !== owner) return
  let snapshot = JSON.stringify(source)
  const d: Data = JSON.parse(snapshot)
  const m = d.mirror!
  const unchanged = () => !signal?.aborted && JSON.stringify(read()) === snapshot
  const checkpoint = () => {
    if (!unchanged()) return false
    const next = JSON.stringify(d)
    if (snapshot !== next) save(JSON.parse(next))
    snapshot = next
    return true
  }
  const overview = await request(c, '/api/huske', undefined, signal)
  if (
    String(overview?.me?.id) !== c.account ||
    !Array.isArray(overview?.items) ||
    !Array.isArray(overview.lists) ||
    !overview.lists.length
  )
    throw Error('Ugyldig oversikt')
  const archive = await request(c, '/api/tasks?archived=1', undefined, signal)
  if (!unchanged()) return
  if (!Array.isArray(archive?.items)) throw Error('Ugyldig arkiv')
  const lists: RemoteList[] = overview.lists.map(checkedList)
  const remote = new Map<number, Base>()
  for (const raw of [...archive.items, ...overview.items]) {
    const item = row(raw)
    if (item.fields.list && !lists.some((l) => l.id === item.fields.list)) item.fields.list = ''
    remote.set(item.id, item)
  }
  if (new Set(lists.map((l) => l.id)).size !== lists.length) throw Error('Duplikat i lister')
  const mine =
    lists.find((l) => l.mine && l.private && l.kind === 'mine') ??
    lists.find((l) => l.mine && l.private)
  if (!mine) throw Error('Ingen privat liste')
  let blocked = false
  let conflict = false
  const byServer = new Map<string, List>()
  const localLists: List[] = []
  for (const l of d.lists) {
    const id = m.lists[l.id]
    let target = lists.find((x) => x.id === id)
    if (!id) {
      // På en ny telefon brukes kontoens lister i stedet for tomme eksempellister.
      if (/^[0-3]$/.test(l.id) && !d.tasks.some((t) => t.list === l.id)) continue
      // En navnelik delt liste skal aldri få private oppgaver ved første innlogging.
      target = lists.find(
        (x) =>
          x.mine && x.private && norm(x.name) === norm(l.name) && !Object.values(m.lists).includes(x.id)
      )
      if (!target && l.name.length <= 40) {
        const response = await request(c, '/api/tasks/lists', { name: l.name, color: l.color }, signal)
        if (!unchanged()) return
        target = checkedList(response.list)
        lists.push(target)
      }
      if (!target) {
        blocked = true
        localLists.push(l)
        continue
      }
    }
    if (!target) {
      delete m.lists[l.id]
      continue
    }
    m.lists[l.id] = target.id
    byServer.set(target.id, l)
  }
  for (const l of lists) {
    const old = byServer.get(l.id)
    const local = {
      id: old?.id ?? 'liste-' + l.id,
      name: l.name,
      color: l.color,
      icon: old?.icon ?? 'lists',
      shared: !l.private,
    }
    m.lists[local.id] = l.id
    byServer.set(l.id, local)
    if (l.id === mine.id) localLists.unshift(local)
    else localLists.push(local)
  }
  d.lists = localLists
  const localId = (id: string) => byServer.get(id || mine.id)!.id
  for (const t of d.tasks) {
    if (!d.lists.some((l) => l.id === t.list)) {
      // En slettet serverliste skal ikke gjøre en uendret oppgave til en lokal flytting.
      if (m.tasks[t.id]) continue
      t.list = localId(mine.id)
    }
  }
  if (!checkpoint()) return
  // Ved tapt POST-svar kan samme oppgave allerede finnes. Ikke bind gamle, like oppgaver.
  if (m.pending) {
    const p = m.pending
    const found = [...remote.values()].find((r) => !p.before.includes(r.id) && same(r.fields, p.fields))
    if (found) m.tasks[p.local] = found
    delete m.pending
  }
  // Lag nye oppgaver først. Lagre kvitteringer uten å flytte grunnlaget for andre oppgaver.
  for (const t of d.tasks) {
    const list = m.lists[t.list]
    if (
      !eligible(t) ||
      m.tasks[t.id] ||
      !list ||
      t.title.trim().length > 200 ||
      t.note.trim().length > 2000
    )
      continue
    const f = fields({ ...t, list })
    m.pending = { local: t.id, fields: f, before: [...remote.keys()] }
    if (!checkpoint()) return
    const result = await request(c, '/api/tasks', payload(f), signal)
    if (!unchanged()) return
    const created = row(result.item)
    remote.set(created.id, created)
    m.tasks[t.id] = created
    delete m.pending
    if (!checkpoint()) return
  }
  const out: Task[] = []
  const localTasks = new Map(d.tasks.map((t) => [t.id, t]))
  const take = (key: string, r: Base, old?: Task) => {
    m.tasks[key] = r
    remote.delete(r.id)
    out.push({
      ...old,
      ...r.fields,
      id: key,
      list: localId(r.fields.list),
      alert: !!old?.alert && !!r.fields.day && !!r.fields.time,
    })
  }
  for (const [key, base] of Object.entries(m.tasks)) {
    const t = localTasks.get(key)
    const r = remote.get(base.id)
    if (!t || t.link?.removed) {
      if (r && r.updated === base.updated && same(r.fields, base.fields)) {
        try {
          await request(c, '/api/tasks/' + r.id, undefined, signal, 'DELETE')
          if (!unchanged()) return
          remote.delete(r.id)
        } catch (e) {
          if (!(e instanceof Error) || e.message !== '403') throw e
          conflict = true
        }
      } else if (r) conflict = true
      delete m.tasks[key]
    }
  }
  for (const t of d.tasks) {
    if (!eligible(t)) {
      out.push(t)
      continue
    }
    const base = m.tasks[t.id]
    const list = m.lists[t.list] || base?.fields.list || mine.id
    if (
      (!m.lists[t.list] && !base) ||
      !list ||
      t.title.trim().length > 200 ||
      t.note.trim().length > 2000
    ) {
      blocked = true
      if (base) remote.delete(base.id)
      out.push(t)
      continue
    }
    const f = fields({
      ...t,
      list: base?.fields.list === '' && t.list === localId(mine.id) ? '' : list,
    })
    let r = remote.get(base.id)
    const keys = (Object.keys(f) as (keyof Fields)[]).filter((k) => f[k] !== base.fields[k])
    if (!r || keys.some((k) => r!.fields[k] !== base.fields[k] && r!.fields[k] !== f[k])) {
      if (keys.length) {
        conflict = true
        out.push({
          ...t,
          id: t.id + '-kopi-' + base.updated,
          list: localId(mine.id),
          flag: true,
          alert: false,
          link: undefined,
        })
      }
      if (!r) {
        delete m.tasks[t.id]
        continue
      }
    } else if (keys.length) {
      const patch = Object.fromEntries(keys.filter((k) => r!.fields[k] !== f[k]).map((k) => [k, f[k]]))
      if (Object.keys(patch).length) {
        const result = await request(c, '/api/tasks/' + r.id, payload(patch), signal, 'PATCH')
        if (!unchanged()) return
        r = row(result.item)
      }
    }
    take(t.id, r, t)
  }
  for (const r of remote.values()) take('huske-' + r.id, r)
  d.tasks = out
  if (!checkpoint()) return
  return { data: d, blocked, conflict }
}
