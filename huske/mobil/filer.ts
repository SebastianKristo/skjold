// Skjold Huske 6 · filene på telefonen. Hver fil skrives ved siden av og byttes inn til slutt. Forrige utgave beholdes.
import { File, Paths } from 'expo-file-system'
import type { Filer } from './migrer'

const fil = (navn: string) => new File(Paths.document, navn)
const forrige = (navn: string) => navn.replace(/\.json$/, '.forrige.json')
export const filer: Filer = {
  les(navn) {
    const f = fil(navn), g = fil(forrige(navn))
    // Hovedfilen mangler bare hvis appen stoppet mellom de to flyttingene under.
    return f.exists ? f.textSync() : g.exists ? g.textSync() : undefined
  },
  skriv(navn, tekst) {
    const ny = fil(navn + '.ny')
    if (ny.exists) ny.delete()
    ny.writeSync(tekst)
    const f = fil(navn), g = fil(forrige(navn))
    if (f.exists) {
      if (g.exists) g.delete()
      new File(f.uri).moveSync(g)
    }
    // write() og move() er ferdige først senere. Lagringen må være ferdig før neste linje, ellers kan oppgaver gå tapt.
    ny.moveSync(f)
  },
  slett(navn) {
    for (const n of [navn, forrige(navn), navn + '.ny']) { const f = fil(n); if (f.exists) f.delete() }
  },
}
/** Leser forrige utgave når hovedfilen er ødelagt. */
export function lesForrige(navn: string) {
  const g = fil(forrige(navn))
  return g.exists ? g.textSync() : undefined
}
