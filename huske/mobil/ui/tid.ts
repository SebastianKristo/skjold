// Datoer og tider slik de står på skjermen.
import { MAANEDER, UKEDAGER, mellom, pluss, ukedag } from '../felles/tolk.js'
import type { Rep } from '../modell.ts'
const stor = (s: string) => s[0].toUpperCase() + s.slice(1)
// UKEDAGER starter på mandag når ukedag() gir 1 for mandag. Sjekkes i test/tid.test.mjs.
export const ukedagNavn = (d: string) => stor(UKEDAGER[(ukedag(d) + UKEDAGER.length - (ukedag('2026-12-21') - UKEDAGER.indexOf('mandag'))) % 7])
export const maaned = (d: string) => MAANEDER[Number(d.slice(5, 7)) - 1]
export const dato = (d: string, idag = '') => Number(d.slice(8)) + '. ' + maaned(d) + (idag && d.slice(0, 4) !== idag.slice(0, 4) ? ' ' + d.slice(0, 4) : '')
export const kortDato = (d: string) => { const m = maaned(d); return Number(d.slice(8)) + '. ' + (m.length > 4 ? m.slice(0, 3) + '.' : m) }
/** «I dag», «I morgen», «Onsdag» den neste uka, ellers dato. */
export function dagTekst(d: string, idag: string) {
  const n = mellom(idag, d)
  return n === 0 ? 'I dag' : n === 1 ? 'I morgen' : n === -1 ? 'I går' : n > 1 && n < 7 ? ukedagNavn(d) : dato(d, idag)
}
export const tid = (t: string) => t.replace(':', '.')
export const mandag = (d: string) => { let x = d; while (ukedagNavn(x) !== 'Mandag') x = pluss(x, -1); return x }
/** Neste lørdag eller mandag, aldri i dag. */
export const nesteDag = (idag: string, navn: string) => { let x = pluss(idag, 1); while (ukedagNavn(x) !== navn) x = pluss(x, 1); return x }
export const REP: [Rep, string][] = [['none', 'Aldri'], ['daily', 'Hver dag'], ['weekdays', 'Hverdager'], ['weekly', 'Hver uke'], ['biweekly', 'Annenhver uke'], ['monthly', 'Hver måned'], ['yearly', 'Hvert år']]
export const repNavn = (r: Rep) => REP.find(([k]) => k === r)![1]
export const PRIO = ['Ingen', 'Lav', 'Middels', 'Høy']
/** Seks uker fra mandagen før den første i måneden. */
export const maanedsdager = (d: string) => { const m = mandag(d.slice(0, 8) + '01'); return Array.from({ length: 42 }, (_, i) => pluss(m, i)) }
export const flertall = (n: number, en: string, flere: string) => n + ' ' + (n === 1 ? en : flere)
