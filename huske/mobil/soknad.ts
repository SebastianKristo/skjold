// Skjold Huske · F6, søknad om konto. Ren logikk uten nettverk, lagring og farger.
// Skjold har ingen rute som sier hvordan det går med en søknad. Til servertråden har en, vet appen bare det brukeren
// selv har svart: at søknaden er sendt. «godkjent», «avslatt» og «utlopt» står klare og brukes først når serveren svarer.
import type { Punkt } from './inngang.ts'

export type Soknad = 'ny' | 'apnet' | 'sendt' | 'venter' | 'godkjent' | 'avslatt' | 'utlopt'
export type Lagret = { domene: string; sendt: number }

/** Søknaden på enheten gjelder bare domenet den ble sendt til. Ukjent form gir null. */
export function tolkSoknad(lagret: string | null, domene: string | null | undefined): Lagret | null {
  if (!lagret || !domene) return null
  try {
    const s = JSON.parse(lagret)
    return s?.domene === domene && Number.isFinite(s.sendt) && s.sendt > 0 ? { domene, sendt: s.sendt } : null
  } catch {
    return null
  }
}

/** De tre trinnene i søknaden: sende, bli godkjent og logge inn. */
export function trinn(s: Soknad): [Punkt, Punkt, Punkt] {
  if (s === 'godkjent') return ['ferdig', 'ferdig', 'na']
  if (s === 'sendt' || s === 'venter') return ['ferdig', 'na', 'venter']
  return ['na', 'venter', 'venter']
}

/** Kan brukeren sende en (ny) søknad i denne tilstanden? */
export function kanSoke(s: Soknad) {
  return s === 'ny' || s === 'apnet' || s === 'avslatt' || s === 'utlopt'
}
