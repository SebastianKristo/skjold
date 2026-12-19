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
export function initial(day: string): Data {
  const lists = ['Jobb', 'Hjemme', 'Personlig', 'Handel'].map((name, i) => ({
    name,
    id: String(i),
    color: colors[i],
    icon: ['case', 'home', 'heart', 'bag'][i],
  }))
  const tasks = [
    ['08:30', 'Send ukeplanen', 'Til teamet', '0'],
    ['10:00', 'Vann plantene', 'Husk basilikumen på kjøkkenet', '1'],
    ['12:30', 'Lunsj med Nora', 'Ved brygga', '2'],
    ['16:00', 'Handle til middag', 'Pasta, tomater og parmesan', '3'],
    ['19:30', 'Ring bestemor', '', '2'],
    ['09:00', 'Hent pakken', 'På vei til jobb', '3'],
    ['17:00', 'Bytt sengetøy', '', '1'],
  ].map(([time, title, note, list], i) => ({
    id: 'demo' + i,
    title,
    note,
    list,
    time,
    day: shift(day, Math.max(0, i - 4)),
    done: i === 0,
    flag: i === 2,
    alert: false,
    example: true,
  }))
  return { lists, tasks }
}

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
