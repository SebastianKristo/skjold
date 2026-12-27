// Fra lageret og innstillingene til varslene på telefonen. Brukes av appen og av bakgrunnsjobben.
import { lesValg } from './innstillinger'
import { finn, synlige, type Lager } from './modell'
import type { Valg } from './plan'
import { planlegg } from './varselplan'
import { fjernViste, oppdater } from './varsler'

export async function settVarsler(l: Lager, kalender?: string, valg: Valg = lesValg()) {
  const oppgaver = synlige(l, kalender)
  await oppdater(planlegg(oppgaver, { paa: valg.varsler, heldag: valg.heldag }, Date.now(), (id) => finn(l, 'list', id)?.name ?? ''), valg.varselTekst)
  await fjernViste((id) => { const t = oppgaver.find((x) => x.id === id); return !t || t.done })
}
