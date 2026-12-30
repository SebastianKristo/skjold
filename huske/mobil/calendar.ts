import { dateKey, pad, when, type Task } from './plan.ts'

/** Hvordan brukeren logget inn. Ny innlogging og utlogging går samme vei. */
export type Vei = 'os' | 'cloud' | 'egen'
export type Connection = { origin: string; token: string; account?: string; huskeOwner?: string; /** Skjold OS som ga tilgangen. Der trekkes den tilbake. */ os?: string; vei?: Vei }
export type Appointment = { id: string; title: string; start: string; end: string; allDay: boolean }

export function server(input: string) {
  const value = input.trim()
  if (!value || /[?#@\\]/.test(value)) throw Error('Bruk bare serveradressen.')
  const url = new URL(value.includes('://') ? value : 'https://' + value)
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.username || url.password)
    throw Error('Bruk en HTTPS-adresse uten sti.')
  return url.origin
}
export function appointments(body: unknown): Appointment[] {
  if (!body || typeof body !== 'object' || !('events' in body) || !Array.isArray(body.events))
    throw Error('Uventet svar fra Skjold Kalender.')
  return body.events.map((e) => {
    if (
      !e ||
      typeof e.title !== 'string' ||
      e.id == null ||
      typeof e.allDay !== 'boolean' ||
      typeof e.start !== 'string' ||
      typeof e.end !== 'string' ||
      !Number.isFinite(Date.parse(e.start)) ||
      !Number.isFinite(Date.parse(e.end))
    )
      throw Error('Ugyldig avtale.')
    return { id: String(e.id), title: e.title, allDay: e.allDay, start: e.start, end: e.end }
  })
}
const hhmm = (d: Date) => pad(d.getHours()) + ':' + pad(d.getMinutes())
export function onDay(e: Appointment, day: string) {
  if (e.allDay) return e.start <= day && e.end > day ? 'Hele dagen' : null
  const start = new Date(e.start),
    end = new Date(e.end)
  if (dateKey(start) === day) return hhmm(start)
  return dateKey(start) < day && end.getTime() > new Date(day + 'T00:00:00').getTime() ? 'Pågår' : null
}
export function eventBody(t: Task) {
  // Kalender tolker felt som norsk tid, også når telefonen er i utlandet.
  function oslo(d: Date) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Oslo',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(d)
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
    return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }
  }
  const start = oslo(when(t)),
    end = oslo(new Date(when(t).getTime() + 1800000))
  return {
    calendar: 'privat',
    title: t.title.trim(),
    date: start.day,
    start: start.time,
    endDate: end.day,
    end: end.time,
    allDay: false,
    repeat: 'none',
    reminder: 'none',
  }
}
export async function request(
  c: Connection,
  path: string,
  payload?: object,
  signal?: AbortSignal,
  method?: 'PATCH' | 'DELETE'
) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, 15000)
  signal?.addEventListener('abort', cancel)
  try {
    const response = await fetch(c.origin + path, {
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'error',
      method: method ?? (payload ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        ...(c.token ? { Authorization: 'Bearer ' + c.token } : {}),
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (!response.ok) throw Error(String(response.status))
    return await response.json()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
export async function getEvents(c: Connection, from: string, to: string, signal: AbortSignal) {
  return appointments(await request(c, '/api/kalender?from=' + from + '&to=' + to, undefined, signal))
}
