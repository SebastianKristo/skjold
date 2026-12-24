// PLASSHOLDER (kontraktens punkt 11): adresser, porter og ruter mot Skjold til servertråden er klar.
// Alt slikt ligger her og ingen andre steder i appen. En endring fra servertråden gjøres i denne fila,
// uten å røre resten av innloggingslaget eller skjermene. Ren logikk, så den kan testes i Node.

export const PLASSHOLDER = {
  /** Tjenestenavnet appen parer med, og navnet i adressen der brukeren godkjenner. */
  tjeneste: 'musikk',
  appnavn: 'Musikk',
  /** Formen på tilgangen fra paringen: `<prefiks>_<64 heksadesimale tegn>`. */
  tilgang: 'skm',
  /** Nøkkelen i lageret Skjold-appene deler på enheten. Verdien er domenet slik brukeren skrev det. */
  deltNokkel: 'skjold.installasjon.v1',

  /** Adressen til Skjold OS. Avgjøres av servertråden: formen på adressen. */
  os: (domene: string) => 'https://' + domene,
  /** Adressen til Skjold Cloud. Avgjøres av servertråden: om Cloud og OS er samme sted. */
  cloud: (domene: string) => 'https://hjem.' + domene,
  /** Appens tjenesteadresse: samme vert med appens faste port. Avgjøres av servertråden: et svar som oppgir adressen. */
  tjenesteadresse: (domene: string) => 'https://' + domene + ':14747',

  ruter: {
    /** F1: paringen med Skjold OS. */
    parStart: '/api/pair-start',
    parHent: '/api/pair-claim',
    godkjenn: (ref: string) => '/mobil/Musikk#pair-' + ref,
    /** Kontoen på appens tjenesteadresse. */
    meg: '/api/me',
    /** F2, F3, F4 og F7 mot Skjold finnes ikke ennå. Tom betyr «mangler». */
    F2: '',
    F3: '',
    F4: '',
    /** F6: søknad om konto hos Skjold Cloud. */
    F6: '/inn?soknad=1',
    F7: '',
    /** F9: trekker tilgangen fra paringen tilbake. */
    F9: '/session/musikk',
  },
} as const;
