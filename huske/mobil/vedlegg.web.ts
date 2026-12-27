// Nettutgaven er bare for utvikling. Vedlegg finnes i appen på telefonen.
import type { Connection } from './calendar'
import type { Vedlegg } from './modell'
export const stoettes = false
export async function velg(): Promise<{ id: string; name: string; lokal: string; mime: string; size: number } | null> { return null }
export const send = undefined as undefined | ((c: Connection, v: Vedlegg, signal?: AbortSignal) => Promise<unknown>)
export async function aapne(_v: Vedlegg, _c: Connection | null) {}
export const bildekilde = (_v: Vedlegg, _c: Connection | null): { uri: string; headers?: Record<string, string> } | null => null
export function rydd() {}
