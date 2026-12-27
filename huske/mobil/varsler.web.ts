import type { Varsel } from './varselplan'
export type Handling = 'aapne' | 'ferdig' | 'utsett'
export const harTillatelse = async () => false
export const beOmTillatelse = async () => false
export async function oppdater(_p: Varsel[], _t: boolean) {}
export async function fjernViste(_: (id: string) => boolean) {}
export async function prove() {}
export const lyttSvar = (_: (oppgave: string, handling: Handling) => void) => () => {}
