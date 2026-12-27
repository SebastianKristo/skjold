// Skjold Huske 6 · lageret som er åpent nå. Én kopi for skjermene, synken og bakgrunnsjobben, så de aldri skriver over hverandre.
import { filnavn, lesLager, migrerFiler, type Filer } from './migrer.ts'
import { angre as angreModell, innboks, nyId, tomtLager, utfor, type Angre, type Endring, type Lager, type Liste } from './modell.ts'
import { taMedGjest } from './synk6.ts'

export type Tilstand = { lager: Lager | null; feil: string }
export function lagButikk(filer: Filer, lesForrige: (navn: string) => string | undefined = () => undefined) {
  let naa: Tilstand = { lager: null, feil: '' }
  let klar = false, klient = '', flyttet = false
  const lyttere = new Set<() => void>()
  const meld = () => lyttere.forEach((f) => f())
  const skriv = (l: Lager) => filer.skriv(filnavn(l.eier), JSON.stringify(l))
  const les = (eier?: string): Lager => {
    try {
      return lesLager(filer, eier) ?? tomtLager(eier)
    } catch (e) {
      // Hovedfilen er skadet. Forrige utgave er høyst én endring gammel.
      const tekst = lesForrige(filnavn(eier))
      const l = tekst ? (JSON.parse(tekst) as Lager) : undefined
      if (l?.v === 6 && (l.eier ?? undefined) === eier) return { ...tomtLager(eier), ...l }
      throw e
    }
  }
  const b = {
    hent: () => naa,
    lytt(f: () => void) { lyttere.add(f); return () => { lyttere.delete(f) } },
    get lager() { return naa.lager },
    /** Flytter gamle data én gang per start, og åpner lageret til kontoen. */
    aapne(eier?: string) {
      try {
        if (!klar) { flyttet = migrerFiler(filer) === 'flyttet' || flyttet; klar = true }
        if (!naa.lager || (naa.lager.eier ?? undefined) !== eier) naa = { lager: les(eier), feil: '' }
      } catch {
        naa = { lager: null, feil: 'Kunne ikke åpne oppgavene på telefonen. Ingenting er slettet. Sjekk ledig plass og prøv igjen.' }
      }
      meld()
      return naa.lager
    },
    get flyttet() { return flyttet },
    /** Lagrer først, viser etterpå. Går lagringen galt, beholdes det som var. */
    sett(l: Lager) {
      if (l === naa.lager) return true
      if (naa.lager && (naa.lager.eier ?? undefined) !== (l.eier ?? undefined)) return false
      try {
        skriv(l)
        naa = { lager: l, feil: '' }
        meld()
        return true
      } catch {
        naa = { ...naa, feil: 'Kunne ikke lagre. Sjekk ledig plass på telefonen.' }
        meld()
        return false
      }
    },
    gjor(e: Endring[]): Angre | null {
      if (!naa.lager || !e.length) return null
      const r = utfor(naa.lager, e)
      return r.lager !== naa.lager && b.sett(r.lager) ? r.angre : null
    },
    angre(a: Angre) { return !!naa.lager && b.sett(angreModell(naa.lager, a)) },
    /** Oppgavene som ble laget uten konto. Leses fra fil, siden kontoens lager er åpent. */
    gjest: () => { try { return lesLager(filer) } catch { return undefined } },
    /** Kontoen lagres før gjesten tømmes. Stopper appen imellom, blir ingenting borte, og ingenting dobbelt. */
    taMedGjest() {
      const g = b.gjest()
      if (!naa.lager?.eier || !g) return false
      if (!b.sett(taMedGjest(naa.lager, g))) return false
      try { filer.skriv(filnavn(), JSON.stringify(tomtLager())) } catch { /* prøves igjen neste gang */ }
      return true
    },
    klient() {
      if (klient) return klient
      const lest = filer.les('huske6-klient.json')
      klient = lest ? JSON.parse(lest).id : ''
      if (!klient) filer.skriv('huske6-klient.json', JSON.stringify({ id: (klient = nyId()) }))
      return klient
    },
    /** Standardlister brukeren valgte i velkomsten. */
    lagLister(lister: { navn: string; ikon: string; farge: string }[]) {
      const har = new Set(naa.lager?.list.map((x: Liste) => x.name.toLowerCase()))
      return b.gjor(lister.filter((x) => !har.has(x.navn.toLowerCase())).map((x, i) => ({ kind: 'list', id: nyId(), ny: { name: x.navn, icon: x.ikon, color: x.farge, pos: (naa.lager?.list.length ?? 0) + i } })))
    },
    innboks: () => (naa.lager ? innboks(naa.lager).id : ''),
  }
  return b
}
export type Butikk = ReturnType<typeof lagButikk>
