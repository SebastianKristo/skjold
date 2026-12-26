// Hvor linja «1 sang · Spilleliste» skal stå på iPhone og iPad: rett over fanelinja når ingenting er i spilleren,
// og rett over minispilleren når noe er det. Ren regning, så den kan prøves uten telefon.
const LUFT = 8;
const FANELINJE = 49;
/** Minispilleren over Apples fanelinje: 48 høy, med luft over og under. */
const MINI = 60;
/** iPad: kapselen (PadMiniPlayer) er 62 høy og står 8 over kanten. */
const PAD_MINI = 70;

/**
 * `innerst` er sikker kant inne i fanen (der regner iOS med fanelinja), `vindu` er kanten til selve skjermen.
 * iOS kan også ha regnet med minispilleren i `innerst`. Den største av de to brukes, så den aldri telles dobbelt.
 */
export function valgBunn({ innerst, vindu, harSpor, pad }: { innerst: number; vindu: number; harSpor: boolean; pad: boolean }) {
  if (pad) return harSpor ? Math.max(innerst, 12) + PAD_MINI + LUFT : Math.max(innerst, 12) + LUFT;
  const medMini = Math.max(vindu, 16) + FANELINJE + MINI;
  return (harSpor ? Math.max(innerst, medMini) : innerst) + LUFT;
}
