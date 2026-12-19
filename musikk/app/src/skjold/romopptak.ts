import type { Metode, Resultat } from './maaling';

export const kanMaale = false;
export async function maal(_vert: string, _metode: Metode, _session: string, _signal: AbortSignal, _meld: (s: string) => void): Promise<Resultat> {
  throw Error('Åpne Musikk på iPhone eller Android for å måle med mobilen.');
}
export async function velgFil(_vert: string, _rom: boolean): Promise<string | undefined> {
  return undefined;
}
