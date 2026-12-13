// Hvor lang er sangen? Metadataene fra biblioteket (Navidrome, Jellyfin, Plex) leser hele filen og har riktig lengde.
// Strømmen gjetter ofte feil: en mp3 med variabel bitrate (VBR) uten Xing-hode får lengden regnet ut fra den første
// rammen (Chrome og Lyrion), så en sang på 3:48 kan vises som 2:38. En transkodet strøm kjenner ofte ikke lengden
// i det hele tatt (0, NaN eller Infinity).
// Derfor: for sanger brukes metadataene når de finnes. Strømmens lengde brukes bare når metadataene mangler, og for
// podkaster, lydbøker og radio, der strømmen selv vet best (feeden kan bomme, og radio har ingen lengde).

export type VarighetSpor = { durationMs?: number; podcast?: unknown; book?: unknown; radio?: unknown };

/** Lengden i sekunder som skal vises og brukes til spoling. 0 = ukjent. */
export function velgVarighet(spor: VarighetSpor | undefined, strømSek: number | undefined): number {
  const strøm = typeof strømSek === 'number' && Number.isFinite(strømSek) && strømSek > 0 ? strømSek : 0;
  const meta = spor?.durationMs && spor.durationMs > 0 ? spor.durationMs / 1000 : 0;
  if (!spor || spor.podcast || spor.book || spor.radio) return strøm || meta;
  return meta || strøm;
}
