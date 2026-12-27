// Skjold Huske 6 · hurtigregistreringen: teksten, markeringene og valgene brukeren har gjort. Ren kode.
import { tolk, type Tolket } from './felles/tolk.js'
import { feltene, finn, innboks, klokke, nyId, oppgaveStandard, type Endring, type Lager, type Oppgave, type Rep } from './modell.ts'

export type Utkast = {
  tekst: string
  avvist: { tekst: string; nr: number }[]
  /** undefined betyr at teksten bestemmer. Alt annet er valgt av brukeren og vinner. */
  liste?: string
  seksjon?: string | null
  dag?: string | null
  tid?: string | null
  rep?: Rep
  prio?: number
  alarm?: number | null
  notat?: string
  flagg?: boolean
}
export const tomtUtkast = (o: Partial<Utkast> = {}): Utkast => ({ tekst: '', avvist: [], ...o })
export const erTomt = (u: Utkast) => !u.tekst.trim() && !u.notat?.trim()

/** Hvilket treff av samme uttrykk dette er. Tolkeren teller uten hensyn til store og små bokstaver. */
export function treffNr(tekst: string, fra: number, til: number) {
  const ord = tekst.slice(fra, til).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...tekst.matchAll(new RegExp(ord, 'gi'))].findIndex((m) => m.index === fra)
}
export type Lest = Tolket & { listeId: string; valgtDag: string | null; tid: string | null; rep: Rep; prio: number }

export function les(l: Lager, u: Utkast, naa: { idag: string; minutt: number }): Lest {
  const o = {
    ...naa,
    avvist: u.avvist,
    mapper: l.folder.map((x) => ({ id: x.id, navn: x.name })),
    lister: l.list.map((x) => ({ id: x.id, navn: x.name, mappe: x.folder, innboks: !!x.inbox })),
    valgtListe: u.liste ?? null,
  }
  let r = tolk(u.tekst, o)
  // Er datoen valgt for hånd, skal datoordene bli stående i tittelen.
  if (u.dag !== undefined || u.tid !== undefined) {
    const vekk = r.spenn.filter((s) => (u.dag !== undefined && s.slag === 'dato') || (u.tid !== undefined && s.slag === 'klokke'))
    if (vekk.length || r.valg.length) {
      const spenn = u.dag !== undefined ? [...vekk, ...r.valg.filter((v) => !vekk.some((s) => s.fra === v.fra))] : vekk
      r = tolk(u.tekst, { ...o, avvist: [...u.avvist, ...spenn.map((s) => ({ tekst: u.tekst.slice(s.fra, s.til), nr: treffNr(u.tekst, s.fra, s.til) }))] })
    }
  }
  const dag = u.dag !== undefined ? u.dag : r.dag
  const tid = u.tid !== undefined ? u.tid : r.minutt !== null ? klokke(r.minutt) : null
  const liste = u.liste ?? r.liste
  return {
    ...r, listeId: finn(l, 'list', liste) ? liste! : innboks(l).id,
    valgtDag: dag ?? (tid !== null && u.dag === undefined ? naa.idag : null),
    tid: dag === null && u.dag === null ? null : tid,
    rep: u.rep ?? r.gjentakelse ?? 'none', prio: u.prio ?? r.prioritet,
  }
}
/** Trykk på en markering: bare dette treffet blir vanlig tekst. */
export const avvis = (u: Utkast, fra: number, til: number): Utkast => ({ ...u, avvist: [...u.avvist, { tekst: u.tekst.slice(fra, til), nr: treffNr(u.tekst, fra, til) }] })
/** Flere datoer i teksten: velges én, blir de andre vanlig tekst. */
export const velgDato = (u: Utkast, r: Tolket, nr: number): Utkast =>
  ({ ...u, avvist: [...u.avvist, ...r.valg.filter((_, i) => i !== nr).map((v) => ({ tekst: u.tekst.slice(v.fra, v.til), nr: treffNr(u.tekst, v.fra, v.til) }))] })

/** Endres teksten, beholdes bare avvisningene som fortsatt finnes i den. */
export function skriv(u: Utkast, tekst: string): Utkast {
  const avvist = u.avvist.filter((a) => {
    const ord = a.tekst.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return [...tekst.matchAll(new RegExp(ord, 'gi'))].length > a.nr
  })
  return { ...u, tekst, avvist }
}
export function lagreUtkast(l: Lager, u: Utkast, naa: { idag: string; minutt: number }, varsel: number | null): { endring: Endring; id: string } | null {
  const r = les(l, u, naa)
  const title = (r.tittel || u.tekst.trim()).slice(0, 200)
  if (!title) return null
  const id = nyId()
  const ny: Partial<Oppgave> = {
    ...oppgaveStandard(l), title, note: (u.notat ?? '').slice(0, 2000), list: r.listeId, section: u.liste ? (u.seksjon ?? null) : null, due: r.valgtDag, time: r.valgtDag ? r.tid : null,
    rep: r.rep, alarm: u.alarm !== undefined ? u.alarm : varsel, prio: r.prio, tags: r.etiketter.slice(0, 20), flag: !!u.flagg,
    pos: l.task.reduce((m, t) => Math.max(m, t.pos), 0) + 1,
  }
  // En gjentakelse trenger en dag å telle fra.
  if (ny.rep !== 'none' && !ny.due) ny.due = naa.idag
  return { id, endring: { kind: 'task', id, ny: { ...feltene('task', ny), created: Date.now() } } }
}
/** Deler teksten i biter for visning, så markeringene kan tegnes og trykkes på. */
export function biter(tekst: string, spenn: { fra: number; til: number; slag: string }[]) {
  const ut: { tekst: string; fra: number; til: number; slag?: string }[] = []
  let i = 0
  for (const s of [...spenn].sort((a, b) => a.fra - b.fra)) {
    if (s.fra < i) continue
    if (s.fra > i) ut.push({ tekst: tekst.slice(i, s.fra), fra: i, til: s.fra })
    ut.push({ tekst: tekst.slice(s.fra, s.til), fra: s.fra, til: s.til, slag: s.slag })
    i = s.til
  }
  if (i < tekst.length) ut.push({ tekst: tekst.slice(i), fra: i, til: tekst.length })
  return ut
}
