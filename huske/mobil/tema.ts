// Skjold Huske 6 · farger. Lyst og mørkt, og appen følger systemet hvis brukeren ikke har valgt.
export type Tema = {
  lys: boolean
  /** Flaten bak alt, kort og skrivefelt. */
  bg: string
  kort: string
  felt: string
  /** Vanlig og dempet tekst, og skillelinjer. */
  ink: string
  dim: string
  linje: string
  /** Gul hovedhandling og blekket oppå. */
  acc: string
  paaAcc: string
  /** Blått som tekst og ikon, og som fylt hake med hvitt oppå. */
  tone: string
  hak: string
  merket: string
  /** Mørk pille med lys tekst (omvendt i mørkt tema). */
  sterk: string
  paaSterk: string
  fare: string
  fareFlate: string
  /** Det blå hodet. */
  hode: string
  hodeDim: string
  nav: string
  toast: string
}
export const dag: Tema = {
  lys: true, bg: '#F0F1F3', kort: '#FFFFFF', felt: '#DFE2E7', ink: '#101114', dim: '#5A5E66', linje: '#1011141F', acc: '#FFD84A', paaAcc: '#101114',
  tone: '#1D3DF2', hak: '#1D3DF2', merket: '#E3E8FF', sterk: '#101114', paaSterk: '#FFFFFF', fare: '#B3261E', fareFlate: '#B3261E', hode: '#1D3DF2', hodeDim: '#DDE3FF', nav: '#FFFFFFF2', toast: '#101114',
}
export const kveld: Tema = {
  lys: false, bg: '#0B0B0D', kort: '#1A1B1F', felt: '#2A2C32', ink: '#F5F5F7', dim: '#A3A6AE', linje: '#FFFFFF1F', acc: '#FFD84A', paaAcc: '#101114',
  tone: '#9DB0FF', hak: '#4A66FF', merket: '#252C4D', sterk: '#F5F5F7', paaSterk: '#101114', fare: '#FF9A92', fareFlate: '#B3261E', hode: '#1B34D6', hodeDim: '#DDE3FF', nav: '#222329F2', toast: '#33343A',
}
export const temaFor = (skjema: string | null | undefined): Tema => (skjema === 'light' ? dag : kveld)
