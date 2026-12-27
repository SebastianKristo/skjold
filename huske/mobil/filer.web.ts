// Skjold Huske 6 · lagring i nettutgaven, som bare brukes til utvikling og prøving.
import type { Filer } from './migrer'
const n = (navn: string) => (navn === 'plan.json' ? 'huske-mobil' : 'huske6:' + navn)
export const filer: Filer = {
  les: (navn) => localStorage.getItem(n(navn)) ?? undefined,
  skriv(navn, tekst) {
    const g = localStorage.getItem(n(navn))
    if (g !== null) localStorage.setItem(n(navn) + ':forrige', g)
    localStorage.setItem(n(navn), tekst)
  },
  slett(navn) { localStorage.removeItem(n(navn)); localStorage.removeItem(n(navn) + ':forrige') },
}
export const lesForrige = (navn: string) => localStorage.getItem(n(navn) + ':forrige') ?? undefined
