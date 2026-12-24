// Skjold Huske · farger for designretning C. «Kveld» er mørkt tema og «Dag» er lyst. Appen følger systemet.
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
  lys: false, bg: '#12130F', panel: '#1F211A', ink: '#F3F4F8', dim: '#B4B8A6', acc: '#D7F25A', onAcc: '#16180D',
  tone: '#D7F25A', felt: '#2A2D22', brikke: '#2C3020', linje: '#33362B', svak: '#FFFFFF14', blek: '#868A78',
  merke: '#3C4420', slor: '#000000A6',
}
export const dag: Tema = {
  lys: true, bg: '#F4F3EA', panel: '#FFFFFF', ink: '#16180D', dim: '#575B48', acc: '#D7F25A', onAcc: '#16180D',
  tone: '#475600', felt: '#FFFFFF', brikke: '#FFFFFF', linje: '#DDDCCB', svak: '#16180D12', blek: '#8A8D7C',
  merke: '#E7F0B4', slor: '#16180D80',
}
export const temaFor = (skjema: string | null | undefined): Tema => (skjema === 'light' ? dag : kveld)
