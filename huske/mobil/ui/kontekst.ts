// Det skjermene trenger av appen: lageret, valgene, navigasjonen og handlingene.
import { createContext, useContext, type ReactNode } from 'react'
import type { SharedValue } from 'react-native-reanimated'
import type { Connection } from '../calendar'
import type { Endring, Lager, Oppgave } from '../modell'
import type { Valg } from '../plan'
import type { GlimtBruk } from '../useGlimt'
import type { useAccount, useCalendar } from '../useCalendar'
import type { useSynk } from '../useSynk'
import type { useSync } from '../useSync'
import type { Utkast } from '../hurtig'

export type Snarvei = 'alle' | 'idag' | 'flagget' | 'fullfort' | 'over' | 'prioritert' | 'utendato' | 'notat'
export type Sted =
  | { s: 'liste'; id: string } | { s: 'mappe'; id: string } | { s: 'smart'; id: string } | { s: 'etikett'; navn: string } | { s: 'utvalg'; hva: Snarvei }
  | { s: 'oppgave'; id: string } | { s: 'innstillinger' } | { s: 'varsler' } | { s: 'konto' } | { s: 'kalender' } | { s: 'vaner' } | { s: 'hjelp' }
export type Valgpunkt = { tekst: string; ik?: string; go: () => void; fare?: boolean; verdi?: string; paa?: boolean; skille?: boolean; mappe?: boolean }
export type Dialog = { tittel: string; tekst?: string; knapper: { tekst: string; art?: 'fare' | 'gul' | 'felt' | 'sterk'; go?: () => void }[] }
export type H = {
  l: Lager
  oppgaver: Oppgave[]
  idag: string
  minutt: number
  valg: Valg
  velg: (v: Partial<Valg>) => void
  /** Utfører og viser beskjed med Angre når tekst er gitt. */
  gjor: (e: Endring[], tekst?: string) => boolean
  toast: (tekst: string) => void
  fane: number
  gaa: (s: Sted) => void
  tilFane: (n: number) => void
  tilbake: () => void
  ark: (a: ReactNode, navn?: string) => void
  /** Navnet på arket som ligger øverst, og om en dialog er åpen. */
  oeverst: () => string
  dialogApen: () => boolean
  lukk: () => void
  meny: (tittel: string, valg: Valgpunkt[]) => void
  dialog: (d: Dialog) => void
  fullfor: (t: Oppgave) => void
  slett: (t: Oppgave) => void
  holdMeny: (t: Oppgave) => void
  nyOppgave: (u?: Partial<Utkast>) => void
  spok: (s: Spokelse) => void
  apen: SharedValue<string>
  rolig: boolean
  /** Skjuler bunnmenyen mens flere oppgaver er valgt. */
  skjulNav: (skjul: boolean) => void
  c: Connection | null
  konto: ReturnType<typeof useAccount>
  kalender: ReturnType<typeof useCalendar>
  bro: ReturnType<typeof useSync>
  synk: ReturnType<typeof useSynk>
  glimt: GlimtBruk
  loggInn: (hva?: 'huske' | 'kalender') => void
  loggUt: () => void
}
/** Kopien av en slettet rad. Bare den lever videre på skjermen; oppgaven er alt borte fra lageret. */
export type Spokelse = { nokkel: number; t: Oppgave; x: number; y: number; b: number; h: number; dx: number; visListe: boolean }
export const Kontekst = createContext<H | null>(null)
export const useH = () => useContext(Kontekst)!
