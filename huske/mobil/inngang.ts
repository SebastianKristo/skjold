// Rene hjelpefunksjoner for oppsettet og innloggingen. Ingen nettverkskall og ingen lagring her.

import type { Vei } from './calendar.ts'

/** `vei` og `os` sier hvordan kontoen logget inn sist. De mangler på eldre innlogginger. */
export type Sist = { navn: string; origin: string; vei?: Vei; os?: string }
/** Oppsettet er en liste med tre punkter. Siden sier hvilket punkt som er åpent, og hva det viser. */
export type Side = 'domene' | 'logg' | 'kode' | 'soknad' | 'lokal' | 'tilbake'
export type Punkt = 'ferdig' | 'na' | 'venter'

/** Vertsnavnet brukeren kjenner igjen, uten protokoll. */
export function vert(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return ''
  }
}

/** Leser lagret konto fra forrige innlogging. Ukjent form gir null. */
export function tolkSist(lagret: string | null): Sist | null {
  if (!lagret) return null
  try {
    const s = JSON.parse(lagret)
    if (typeof s?.navn !== 'string' || typeof s?.origin !== 'string') return null
    const navn = s.navn.trim().slice(0, 80)
    if (!navn || !/^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(s.origin)) return null
    const os = typeof s.os === 'string' && /^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(s.os) ? s.os : undefined
    return { navn, origin: s.origin, ...(['os', 'cloud', 'egen'].includes(s.vei) && { vei: s.vei }), ...(os && { os }) }
  } catch {
    return null
  }
}

/** Første side når innloggingen åpnes: lagret konto, så innloggingsvalgene, og domenefeltet når domenet mangler. */
export function forsteSide(kalender: boolean, sist: Sist | null, harDomene = true): Side {
  if (kalender) return 'logg'
  if (sist) return 'tilbake'
  return harDomene ? 'logg' : 'domene'
}

/** Uten lagret Skjold-domene kommer domenefeltet før innloggingsvalgene. */
export function medDomene(side: Side, kalender: boolean, harDomene: boolean): Side {
  return !kalender && !harDomene && (side === 'logg' || side === 'kode' || side === 'soknad') ? 'domene' : side
}

/** Siden Tilbake fører til. null betyr at innloggingen lukkes. */
export function forrige(side: Side, kalender: boolean, sist: Sist | null, harDomene = true): Side | null {
  const rot = forsteSide(kalender, sist, harDomene)
  if (side === rot) return null
  if (side === 'kode' || side === 'soknad') return 'logg'
  if (side === 'lokal') return 'domene'
  if (side === 'domene') return kalender || harDomene ? 'logg' : rot
  return rot
}

/** Hvor langt de tre punktene er kommet: Skjold-domenet, kontoen og listene. */
export function punkter(side: Side): [Punkt, Punkt, Punkt] {
  return side === 'domene' || side === 'lokal' ? ['na', 'venter', 'venter'] : ['ferdig', 'na', 'venter']
}

/** Tiden som er igjen av koden, som 2:59. */
export function igjen(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
