// Rene hjelpefunksjoner for velkomst og innlogging. Ingen nettverkskall og ingen lagring her.

export type Sist = { navn: string; origin: string }
export type Side = 'velkomst' | 'start' | 'logg' | 'metoder' | 'server' | 'lokal' | 'os' | 'tilbake'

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
    return { navn, origin: s.origin }
  } catch {
    return null
  }
}

/** Første side når innloggingen åpnes. */
export function forsteSide(kalender: boolean, sist: Sist | null, oppsettFerdig: boolean, harDomene = true): Side {
  if (kalender) return 'logg'
  if (sist) return 'tilbake'
  if (!oppsettFerdig) return 'velkomst'
  return harDomene ? 'start' : 'server'
}

/** Uten lagret Skjold-domene kommer domenefeltet før innloggingsvalgene. */
export function medDomene(side: Side, kalender: boolean, harDomene: boolean): Side {
  return !kalender && !harDomene && (side === 'start' || side === 'logg' || side === 'metoder' || side === 'os') ? 'server' : side
}

/** Siden Tilbake fører til. null betyr at innloggingen lukkes. */
export function forrige(side: Side, kalender: boolean, sist: Sist | null, oppsettFerdig: boolean, harDomene = true): Side | null {
  const rot = forsteSide(kalender, sist, oppsettFerdig, harDomene)
  if (side === rot) return null
  if (side === 'os') return 'metoder'
  if (side === 'lokal') return 'server'
  if (side === 'metoder') return 'logg'
  if (side === 'logg' && !kalender && rot !== 'start') return 'start'
  if (side === 'server') return kalender ? 'logg' : harDomene ? 'start' : rot
  return rot
}
