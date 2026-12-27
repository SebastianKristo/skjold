// Skjold Huske 6 · velger riktig synk. Nye servere har /api/huske/v6. Eldre servere svarer 404, og da brukes den gamle synken.
import { fraData, tilData } from './bro.ts'
import type { Connection } from './calendar.ts'
import { exchangeHuske } from './huskeSync.ts'
import { NettFeil, hentAlt, oppgrader, synk, type Filsender, type Lagring } from './synk6.ts'

export const skjul = (e: unknown) => (e instanceof NettFeil ? e.status : e instanceof Error && /^\d{3}$/.test(e.message) ? Number(e.message) : 0)

async function gammelRunde(c: Connection, eier: string, lagring: Lagring, signal?: AbortSignal) {
  const les = () => {
    const l = lagring.les()
    return l?.eier === eier && l.gammel ? l : undefined
  }
  const r = await exchangeHuske(c, () => { const l = les(); return l && tilData(l) }, (d) => { const l = les(); if (l) lagring.lagre(fraData(l, d)) }, signal)
  return r ? { blokkert: r.blocked, konflikt: r.conflict } : undefined
}

export type Utfall = { art: 'v6' | 'gammel'; blokkert?: boolean; konflikt?: boolean } | undefined
export async function runde(c: Connection, eier: string, klient: string, lagring: Lagring, send?: Filsender, signal?: AbortSignal): Promise<Utfall> {
  const les = () => { const l = lagring.les(); return !signal?.aborted && l?.eier === eier ? l : undefined }
  let l = les()
  if (!l) return
  if (!l.gammel) {
    try {
      return (await synk(c, eier, klient, lagring, send, signal)) ? { art: 'v6' } : undefined
    } catch (e) {
      l = les()
      // Bare en konto som aldri har brukt v6, kan gå over til den gamle synken. Ellers er 404 en feil på serveren.
      if (skjul(e) !== 404 || !l || l.rev > 0) throw e
      lagring.lagre({ ...l, gammel: true, ko: [], mirror: l.mirror ?? { owner: eier, lists: {}, tasks: {} } })
      return { art: 'gammel', ...(await gammelRunde(c, eier, lagring, signal)) }
    }
  }
  let ny
  try {
    ny = await hentAlt(c, 0, signal)
  } catch (e) {
    if (skjul(e) !== 404) throw e
    const r = await gammelRunde(c, eier, lagring, signal)
    return r && { art: 'gammel', ...r }
  }
  // Serveren er oppdatert. Gjør en siste runde på gamle måten, så speilet er likt serveren, og flytt så over.
  await gammelRunde(c, eier, lagring, signal).catch(() => {})
  ny = await hentAlt(c, 0, signal)
  l = les()
  if (!l?.gammel) return
  lagring.lagre(oppgrader(l, ny))
  return (await synk(c, eier, klient, lagring, send, signal)) ? { art: 'v6' } : undefined
}
