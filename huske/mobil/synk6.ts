// Skjold Huske 6 · synken mot /api/huske/v6 (docs/KONTRAKT6.md). Ren logikk: nettet og lagringen kommer inn som funksjoner.
import type { Connection } from './calendar.ts'
import { LOKAL_INNBOKS, SLAG, feltene, innboks, lik, nyId, tomtLager, type Endring, type Konflikt, type Lager, type Liste, type Op, type Oppgave, type Slag, type Vedlegg, utfor } from './modell.ts'

export class NettFeil extends Error {
  status: number
  constructor(status: number) { super(String(status)); this.status = status }
}
export const V6 = '/api/huske/v6'
export const HODE = { 'Huske-Klient': '6' }
type Svar = { rev: number; more?: boolean; full?: boolean; user?: { id: string; name: string }; inbox?: string; lists?: string[]; items?: any[]; gone?: { kind: Slag; id: string }[] }
type Resultat = { op: string; status: string; item?: any; fields?: Record<string, { mine: unknown; theirs: unknown }>; error?: string }

export async function kall(c: Connection, sti: string, valg: { method?: string; body?: unknown; signal?: AbortSignal; frist?: number } = {}) {
  const stopp = new AbortController(), avbryt = () => stopp.abort()
  const ur = setTimeout(avbryt, valg.frist ?? 20000)
  valg.signal?.addEventListener('abort', avbryt)
  try {
    const json = valg.body !== undefined
    const r = await fetch(c.origin + V6 + sti, {
      method: valg.method ?? (json ? 'POST' : 'GET'), signal: stopp.signal, credentials: 'omit', redirect: 'error',
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + c.token, ...HODE, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      ...(json ? { body: JSON.stringify(valg.body) } : {}),
    })
    if (!r.ok) throw new NettFeil(r.status)
    return await r.json()
  } finally {
    clearTimeout(ur)
    valg.signal?.removeEventListener('abort', avbryt)
  }
}

const navn = (p: any) => String(p?.title ?? p?.name ?? p?.text ?? 'Oppgave')
const rent = (item: any) => { const { kind: _, ...p } = item; return p }
/** Serverens post, med egne endringer som ikke er sendt ennå, lagt oppå. */
function medKo(ko: Op[], kind: Slag, id: string, post: any) {
  let p = post
  for (const o of ko) if (o.kind === kind && o.id === id) p = o.delete ? undefined : o.set ? { ...(p ?? { id }), ...o.set } : p
  return p
}
function sett(l: Lager, kind: Slag, id: string, server: any | undefined, ko = l.ko) {
  const gammel = (l[kind] as any[]).find((x) => x.id === id)
  const p = medKo(ko, kind, id, server)
  if (!p) return { ...l, [kind]: (l[kind] as any[]).filter((x) => x.id !== id || x.kal?.removed) } as Lager
  const post = { ...p, ...(kind === 'task' && gammel?.kal ? { kal: gammel.kal } : {}), ...(kind === 'file' && gammel?.lokal ? { lokal: gammel.lokal } : {}), ...(gammel?.feil ? { ...gammel.avvist?.set, feil: gammel.feil, avvist: gammel.avvist } : {}) }
  if (gammel && lik(gammel, post)) return l
  return { ...l, [kind]: gammel ? (l[kind] as any[]).map((x) => (x === gammel ? post : x)) : [...(l[kind] as any[]), post] } as Lager
}
const venterNy = (ko: Op[], kind: Slag, id: string) => ko.some((o) => o.kind === kind && o.id === id && (o.revive || (o.base === undefined && !!o.set && !o.was)))

/** Tar inn et svar fra GET /sync. */
export function hentet(l: Lager, s: Svar): Lager {
  if (!Number.isSafeInteger(s?.rev) || !Array.isArray(s.items)) throw Error('Ugyldig svar')
  let ut = l
  if (s.full) {
    // Bygg på nytt fra svaret. Behold det som bare finnes her: køen, usendte vedlegg, kalenderoppgaver og vaner.
    ut = { ...ut, konflikter: ut.konflikter }
    for (const kind of SLAG)
      ut = { ...ut, [kind]: (ut[kind] as any[]).filter((p) => venterNy(ut.ko, kind, p.id) || p.feil || (kind === 'file' && p.venter) || (kind === 'task' && (p.kal?.removed || p.id.startsWith('kal-'))) || (kind === 'list' && p.id === LOKAL_INNBOKS) || s.items!.some((i) => i.kind === kind && i.id === p.id)) } as Lager
  }
  for (const i of s.items) if (SLAG.includes(i?.kind) && typeof i.id === 'string') ut = sett(ut, i.kind, i.id, rent(i))
  for (const g of s.gone ?? []) if (SLAG.includes(g?.kind) && !ut.ko.some((o) => o.kind === g.kind && o.id === g.id && !o.delete)) {
    ut = sett(ut, g.kind, g.id, undefined, [])
    if (g.kind === 'task') ut = { ...ut, comment: ut.comment.filter((x) => x.task !== g.id), file: ut.file.filter((x) => x.task !== g.id) }
    if (g.kind === 'folder') ut = { ...ut, list: ut.list.map((x) => (x.folder === g.id ? { ...x, folder: null } : x)) }
  }
  if (Array.isArray(s.lists) && !s.more) {
    const har = new Set(s.lists), beholdt = (x: Liste) => har.has(x.id) || x.id === LOKAL_INNBOKS || !!x.feil || venterNy(ut.ko, 'list', x.id)
    const lister = new Set(ut.list.filter(beholdt).map((x) => x.id))
    if (lister.size !== ut.list.length) ut = { ...ut, list: ut.list.filter(beholdt) }
    const ok = (t: Oppgave) => lister.has(t.list) || !!t.feil || t.id.startsWith('kal-') || venterNy(ut.ko, 'task', t.id)
    if (!ut.task.every(ok)) {
      const vekk = new Set(ut.task.filter((t) => !ok(t)).map((t) => t.id))
      ut = { ...ut, task: ut.task.filter((t) => !vekk.has(t.id)), comment: ut.comment.filter((x) => !vekk.has(x.task)), file: ut.file.filter((x) => !vekk.has(x.task)), ko: ut.ko.filter((o) => o.kind !== 'task' || !vekk.has(o.id)) }
    }
  }
  if (s.inbox && ut.list.some((x) => x.id === s.inbox)) ut = brukInnboks(ut, s.inbox)
  return { ...ut, rev: s.rev, ...(s.user ? { bruker: { id: String(s.user.id), name: String(s.user.name ?? '') } } : {}) }
}
/** Serverens innboks tar over for den som ble laget på telefonen. */
function brukInnboks(l: Lager, id: string): Lager {
  if (l.list.every((x) => x.id !== LOKAL_INNBOKS && !!x.inbox === (x.id === id))) return l
  const bytt = <T extends { list?: unknown }>(x: T): T => (x.list === LOKAL_INNBOKS ? { ...x, list: id } : x)
  return {
    ...l,
    list: l.list.filter((x) => x.id !== LOKAL_INNBOKS).map((x) => (!!x.inbox === (x.id === id) ? x : { ...x, inbox: x.id === id })),
    task: l.task.map(bytt),
    ko: l.ko.map((o) => (o.sendt || o.kind !== 'task' || (o.set?.list !== LOKAL_INNBOKS && o.was?.list !== LOKAL_INNBOKS) ? o : { ...o, ...(o.set ? { set: bytt(o.set) } : {}), ...(o.was ? { was: bytt(o.was) } : {}) })),
  }
}

/** Tar inn resultatene fra POST /sync. Køen tømmes for alt serveren har svart på. */
export function besvart(l: Lager, svar: { rev?: number; results?: Resultat[] }): Lager {
  if (!Array.isArray(svar?.results)) throw Error('Ugyldig svar')
  let ut = l
  for (const r of svar.results) {
    const op = ut.ko.find((o) => o.op === r.op)
    if (!op) continue
    const { kind, id } = op
    const lokal = (ut[kind] as any[]).find((x) => x.id === id)
    ut = { ...ut, ko: ut.ko.filter((o) => o !== op) }
    // Neste operasjon på samme post bygger på det serveren har nå.
    if (r.item?.rev !== undefined) ut = { ...ut, ko: ut.ko.map((o) => (o.kind === kind && o.id === id && !o.sendt && o.base !== undefined ? { ...o, base: r.item.rev } : o)) }
    const meld = (k: Konflikt) => { ut = { ...ut, konflikter: [...ut.konflikter.filter((x) => x.kind !== kind || x.id !== id), k] } }
    if (r.status === 'ok') {
      if (r.item && !op.delete) ut = sett(ut, kind, id, rent(r.item))
    } else if (r.status === 'conflict') {
      if (r.item) ut = sett(ut, kind, id, rent(r.item))
      if (r.fields && Object.keys(r.fields).length) meld({ kind, id, navn: navn(r.item ?? lokal), art: 'felt', felt: r.fields })
    } else if (r.status === 'changed') {
      if (r.item) ut = sett(ut, kind, id, rent(r.item))
      meld({ kind, id, navn: navn(r.item ?? lokal), art: 'sletting' })
    } else if (r.status === 'gone') {
      if (!op.delete) {
        const post = lokal ? feltene(kind, lokal) : { ...op.set }
        ut = { ...sett(ut, kind, id, undefined, []), ko: ut.ko.filter((o) => o.kind !== kind || o.id !== id) }
        if (kind !== 'comment' && kind !== 'file' && navn(post)) meld({ kind, id, navn: navn(post), art: 'borte', post })
      }
    } else {
      // Avvist. Behold det brukeren skrev, og si hvorfor.
      const feil = String(r.error || (r.status === 'denied' ? 'Du har ikke tilgang til å endre dette.' : 'Serveren godtok ikke verdien.')).slice(0, 200)
      if (r.item && op.delete) ut = sett(ut, kind, id, rent(r.item))
      if (lokal) ut = { ...ut, [kind]: (ut[kind] as any[]).map((x) => (x.id === id ? { ...x, feil, avvist: { set: { ...x.avvist?.set, ...op.set }, ...(op.was ? { was: { ...op.was, ...x.avvist?.was } } : {}) } } : x)) } as Lager
    }
  }
  return ut
}

// ── konflikter ────────────────────────────────────────────────────────────
export const glem = (l: Lager, k: Konflikt): Lager => ({ ...l, konflikter: l.konflikter.filter((x) => x !== k && !(x.kind === k.kind && x.id === k.id)) })
/** «Bruk min»: send egne verdier på nytt, med serverens verdi som utgangspunkt. */
export function brukMin(l: Lager, k: Konflikt): Lager {
  const ut = glem(l, k)
  if (k.art === 'felt' && k.felt) return utfor(ut, [{ kind: k.kind, id: k.id, set: Object.fromEntries(Object.entries(k.felt).map(([f, v]) => [f, v.mine])) }]).lager
  if (k.art === 'sletting') return utfor(ut, [{ kind: k.kind, id: k.id, slett: true }]).lager
  if (k.art === 'borte' && k.post) {
    const post = { ...k.post } as Record<string, unknown>
    if (k.kind === 'task' && !ut.list.some((x) => x.id === post.list)) Object.assign(post, { list: innboks(ut).id, section: null })
    const uten = utfor(ut, [{ kind: k.kind, id: k.id, ny: post }], { uten: true }).lager
    return { ...uten, ko: [...uten.ko, { op: nyId(), kind: k.kind, id: k.id, revive: true, set: feltene(k.kind, post) }] }
  }
  return ut
}

// ── runden ────────────────────────────────────────────────────────────────
export type Lagring = { les(): Lager | undefined; lagre(l: Lager): void }
export type Filsender = (c: Connection, v: Vedlegg, signal?: AbortSignal) => Promise<any>
/** Henter det som er nytt. Et fullt svar samles før det brukes, så lageret aldri bygges av en halv liste. */
export async function hentAlt(c: Connection, siden: number, signal?: AbortSignal): Promise<Svar> {
  let s: Svar = await kall(c, '/sync?since=' + siden + '&limit=500', { signal })
  const sjekk = () => { if (!Array.isArray(s?.items) || !Number.isSafeInteger(s.rev) || (s.user && String(s.user.id) !== c.account)) throw Error('Ugyldig svar') }
  sjekk()
  if (!s.full) return s
  const items = [...s.items!], gone = [...(s.gone ?? [])]
  for (let i = 0; s.more && i < 1000; i++) {
    s = await kall(c, '/sync?since=' + s.rev + '&limit=500', { signal })
    sjekk()
    items.push(...s.items!)
    gone.push(...(s.gone ?? []))
  }
  const siste = new Map(items.map((x) => [x.kind + ':' + x.id, x]))
  for (const g of gone) siste.delete(g.kind + ':' + g.id)
  return { ...s, full: true, more: false, items: [...siste.values()], gone: [] }
}
/**
 * Én runde: send køen, send vedlegg, hent det som er nytt. Lageret leses på nytt etter hvert svar,
 * så det brukeren gjør mens vi venter, ikke går tapt. 404 på hele /v6 kastes som NettFeil(404).
 */
export async function synk(c: Connection, eier: string, klient: string, lagring: Lagring, send?: Filsender, signal?: AbortSignal) {
  const naa = () => {
    const l = lagring.les()
    return !signal?.aborted && l?.eier === eier && !l.gammel ? l : undefined
  }
  const hent = async () => {
    for (let i = 0; i < 100; i++) {
      const l = naa()
      if (!l) return false
      const s = await hentAlt(c, l.rev, signal)
      const n = naa()
      if (!n) return false
      lagring.lagre(hentet(n, s))
      if (!s.more) return true
    }
    return false
  }
  // Første gang hentes alt før noe sendes. Da finnes serverens innboks og lister.
  if (naa()?.rev === 0 && !(await hent())) return false
  for (let i = 0; i < 50; i++) {
    let l = naa()
    if (!l) return false
    if (!l.ko.length) break
    const ops = l.ko.slice(0, 200)
    const ider = new Set(ops.map((o) => o.op))
    // Merk som sendt før sending. Mistes svaret, sendes nøyaktig det samme igjen.
    if (ops.some((o) => !o.sendt)) lagring.lagre((l = { ...l, ko: l.ko.map((o) => (ider.has(o.op) ? { ...o, sendt: true } : o)) }))
    const s = await kall(c, '/sync', { body: { client: klient, ops: ops.map(({ sendt: _, ...o }) => o) }, signal, frist: 60000 })
    l = naa()
    if (!l) return false
    const n = besvart(l, s)
    lagring.lagre(n)
    if (n.ko.some((o) => ider.has(o.op))) throw Error('Serveren svarte ikke på alt')
  }
  if (send)
    for (const v of naa()?.file.filter((x) => x.venter && !x.feil) ?? []) {
      let item: any, feil: string | undefined
      try {
        item = (await send(c, v, signal))?.item
      } catch (e) {
        if (!(e instanceof NettFeil) || ![400, 403, 404, 409, 413, 415].includes(e.status)) throw e
        feil = e.status === 413 ? 'Filen er for stor, eller det er ikke plass.' : e.status === 415 ? 'Filtypen støttes ikke. Bruk bilde eller PDF.' : 'Filen kunne ikke lastes opp.'
      }
      const l = naa()
      if (!l) return false
      lagring.lagre({ ...l, file: l.file.map((x) => (x.id !== v.id ? x : feil ? { ...x, feil } : { ...x, ...(item ? rent(item) : {}), venter: undefined })) })
    }
  return hent()
}

/**
 * Fra den gamle synken til v6, eller fra ny konto uten /v6 til den gamle. Serveren gir gamle oppgaver nye ID-er,
 * så de kjennes igjen på innholdet serveren hadde sist. Lokale endringer og felt serveren ikke kjente, sendes etterpå.
 */
export function oppgrader(l: Lager, s: Svar): Lager {
  const m = l.mirror
  const ledige = new Map<string, any[]>()
  const nokkel = (t: any) => JSON.stringify([String(t.title).trim(), String(t.note ?? '').trim(), t.list || s.inbox, !!t.done, !!t.flag, t.due || null, t.time || null])
  for (const i of s.items ?? []) if (i.kind === 'task') { const k = nokkel(i); ledige.set(k, [...(ledige.get(k) ?? []), i]) }
  let ut: Lager = { ...tomtLager(l.eier), vaner: l.vaner, syncing: l.syncing, kalenderAv: l.kalenderAv, spurt: l.spurt, bruker: l.bruker, comment: [], file: l.file.filter((x) => x.venter) }
  const listeNavn = new Map(l.list.map((x) => [x.id, m?.lists[x.id] ?? x.id]))
  ut.list = [ut.list[0]]
  ut = hentet(ut, { ...s, full: true })
  const endringer: Endring[] = []
  for (const x of l.folder) endringer.push({ kind: 'folder', id: x.id, ny: feltene('folder', x) })
  for (const x of l.smart) endringer.push({ kind: 'smart', id: x.id, ny: feltene('smart', x) })
  for (const x of l.list) {
    const id = listeNavn.get(x.id)!
    if (id === LOKAL_INNBOKS || x.shared) continue
    const server = ut.list.find((y) => y.id === id)
    if (!server) { if (!m?.lists[x.id]) endringer.push({ kind: 'list', id, ny: feltene('list', x) }) }
    else endringer.push({ kind: 'list', id, set: { ...(x.folder ? { folder: x.folder } : {}), ...(x.sections.length ? { sections: x.sections } : {}), ...(x.icon && !server.icon && !x.inbox ? { icon: x.icon } : {}) } })
  }
  const bytt = new Map<string, string>()
  const kal = new Map<string, Oppgave['kal']>()
  for (const t of l.task) {
    const kjent = m?.tasks[t.id]
    const liste = t.list === LOKAL_INNBOKS ? innboks(ut).id : listeNavn.get(t.list) ?? innboks(ut).id
    if (t.id.startsWith('kal-') || t.kal?.removed) { ut = { ...ut, task: [...ut.task, { ...t, list: liste }] }; continue }
    const felt = { ...feltene('task', t), list: liste }
    if (!kjent) { endringer.push({ kind: 'task', id: t.id, ny: felt }); if (t.kal) kal.set(t.id, t.kal); continue }
    const f = kjent.fields
    const treff = ledige.get(nokkel({ ...f, due: f.day, time: f.time }))?.shift()
    if (!treff) {
      // Endret eller slettet av andre siden sist. Er den også endret her, beholdes den som en egen oppgave.
      const endret = nokkel({ ...f, due: f.day }) !== nokkel({ ...t, list: liste })
      if (endret) endringer.push({ kind: 'task', id: t.id.length >= 8 ? t.id : nyId(), ny: felt })
      continue
    }
    bytt.set(t.id, treff.id)
    if (t.kal) kal.set(treff.id, t.kal)
    const set: Record<string, unknown> = {}
    const basis: Record<string, unknown> = { title: f.title, note: f.note, list: f.list || s.inbox, done: f.done, flag: f.flag, due: f.day || null, time: f.time || null }
    for (const [k, v] of Object.entries(basis)) if (!lik((felt as any)[k], v)) set[k] = (felt as any)[k]
    // Felt som bare fantes på telefonen. En tom verdi skal ikke slette noe serveren har.
    for (const k of ['rep', 'alarm', 'prio', 'tags', 'subs', 'section', 'link', 'snoozeUntil'] as const) {
      const v = (felt as any)[k]
      if (Array.isArray(v) ? v.length : k === 'rep' ? v !== 'none' : k === 'alarm' ? true : v) set[k] = v
    }
    endringer.push({ kind: 'task', id: treff.id, set })
  }
  // Slettet på telefonen, men ikke sendt.
  for (const [id, x] of Object.entries(m?.tasks ?? {}))
    if (!l.task.some((t) => t.id === id)) {
      const treff = ledige.get(nokkel({ ...x.fields, due: x.fields.day, time: x.fields.time }))?.shift()
      if (treff) endringer.push({ kind: 'task', id: treff.id, slett: true })
    }
  for (const x of l.comment) endringer.push({ kind: 'comment', id: x.id, ny: { ...feltene('comment', x), task: bytt.get(x.task) ?? x.task } })
  ut = utfor({ ...ut, gammel: undefined }, endringer).lager
  return { ...ut, gammel: undefined, mirror: undefined, file: ut.file.map((x) => ({ ...x, task: bytt.get(x.task) ?? x.task })), task: ut.task.map((t) => (kal.has(t.id) ? { ...t, kal: kal.get(t.id) } : t)) }
}

/** Legger gjestens oppgaver til kontoen. Brukes bare når brukeren har sagt ja. Trygg å kjøre to ganger. */
export function taMedGjest(konto: Lager, gjest: Lager): Lager {
  const inn = innboks(konto).id, gjestInn = innboks(gjest).id
  const liste = (id: string) => (id === gjestInn ? inn : id)
  const e: Endring[] = []
  for (const x of gjest.folder) e.push({ kind: 'folder', id: x.id, ny: feltene('folder', x) })
  for (const x of gjest.list) if (!x.inbox) e.push({ kind: 'list', id: x.id, ny: feltene('list', x) })
  for (const x of gjest.smart) e.push({ kind: 'smart', id: x.id, ny: feltene('smart', x) })
  for (const x of gjest.task) if (!x.kal) e.push({ kind: 'task', id: x.id, ny: { ...feltene('task', x), list: liste(x.list), created: x.created } })
  for (const x of gjest.comment) e.push({ kind: 'comment', id: x.id, ny: { ...feltene('comment', x), created: x.created } })
  for (const x of gjest.file) e.push({ kind: 'file', id: x.id, ny: { task: x.task, name: x.name, lokal: x.lokal, mime: x.mime, size: x.size, venter: true } })
  const ut = utfor(konto, e).lager
  return { ...ut, spurt: true, vaner: [...ut.vaner, ...gjest.vaner.filter((v) => !ut.vaner.some((y) => y.id === v.id))] }
}
export const harInnhold = (l?: Lager) => !!l && (l.task.some((t) => !t.kal) || l.list.some((x) => !x.inbox) || l.folder.length > 0 || l.vaner.length > 0)
