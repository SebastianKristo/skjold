import { fraData, tilData } from './bro'
import type { Connection } from './calendar'
import { butikk } from './lager'
import type { Data } from './plan'
import { scope } from './reconcile'
import { runde } from './runde'
import { transfer } from './transfer'
import { send } from './vedlegg'

// Samme kø brukes av tidsuret, lokale endringer og bakgrunnsjobben. Kalender og Huske deler lager, så bare én går om gangen.
let tail: Promise<unknown> = Promise.resolve()
function iKo<T>(f: () => Promise<T>): Promise<T> {
  const jobb = tail.then(f)
  tail = jobb.catch(() => {})
  return jobb
}
const les = (): Data | undefined => (butikk.lager ? tilData(butikk.lager) : undefined)
const lagre = (d: Data) => { if (butikk.lager && !butikk.sett(fraData(butikk.lager, d))) throw Error('Kunne ikke lagre') }
export const runSync = (c: Connection, signal?: AbortSignal) => iKo(() => transfer(c, les, lagre, signal))
export const runHuske = (c: Connection, signal?: AbortSignal) => iKo(async () => {
  const eier = scope(c)
  if (!eier) return
  return runde(c, eier, butikk.klient(), { les: () => butikk.lager ?? undefined, lagre: (l) => { if (!butikk.sett(l)) throw Error('Kunne ikke lagre') } }, send as never, signal)
})
