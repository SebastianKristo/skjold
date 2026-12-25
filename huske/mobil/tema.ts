// Skjold Huske · farger for designretning C, i blått som appikonet og uten grønnskjær. «Kveld» er mørkt tema og «Dag» er lyst. Appen følger systemet.
export type Tema = {
  lys: boolean
  /** Flaten bak alt. */
  bg: string
  /** Kort og paneler. */
  panel: string
  /** Vanlig tekst og dempet tekst. */
  ink: string
  dim: string
  /** Signalfargen som fyll, og blekket som står oppå den og oppå listefargene. */
  acc: string
  onAcc: string
  /** Signalfargen når den er tekst eller ikon rett på flaten. */
  tone: string
  /** Skrivefelt, valgbrikker, skillelinjer og svake flater. */
  felt: string
  brikke: string
  linje: string
  svak: string
  /** Dempet tall i kalenderen og markøren i fanelinjen på Android. */
  blek: string
  merke: string
  /** Bakteppet bak ark som ligger over innholdet. */
  slor: string
}

export const kveld: Tema = {
  lys: false, bg: '#101116', panel: '#1B1D26', ink: '#F3F4F8', dim: '#A9AEC0', acc: '#9DB4FF', onAcc: '#12131A',
  tone: '#9DB4FF', felt: '#262936', brikke: '#272B3A', linje: '#2F3342', svak: '#FFFFFF14', blek: '#7E8396',
  merke: '#2A3358', slor: '#000000A6',
}
export const dag: Tema = {
  lys: true, bg: '#F3F4F8', panel: '#FFFFFF', ink: '#12131A', dim: '#565A6B', acc: '#9DB4FF', onAcc: '#12131A',
  tone: '#2F55D4', felt: '#FFFFFF', brikke: '#FFFFFF', linje: '#DCDEE8', svak: '#12131A12', blek: '#8A8EA0',
  merke: '#DFE6FF', slor: '#12131A80',
}
export const temaFor = (skjema: string | null | undefined): Tema => (skjema === 'light' ? dag : kveld)
