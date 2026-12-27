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

  /** Adressen til Skjold OS på en vert. */
  os: (domene: string) => 'https://' + domene,
  /** Vertene der Skjold OS kan svare, i rekkefølge: slik brukeren skrev det, så `sky.<domenet>` (OS-027). */
  osVerter: (domene: string) => (domene.startsWith('sky.') ? [domene] : [domene, 'sky.' + domene]),
  /** Adressen til Skjold Cloud, en egen tjeneste for servere uten Skjold OS. Finnes ikke i Skjold OS. */
  cloud: (domene: string) => 'https://hjem.' + domene,
  /** Reserve når en eldre Skjold OS ikke oppgir adressen i svaret fra paringen: samme vert med appens faste port. */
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
    /** F6 når domenet hører til Skjold OS. */
    kontoOs: '/mobil/Skjold#register',
    F7: '',
    /** F9: trekker tilgangen fra paringen tilbake. */
    F9: '/session/musikk',
    /** Prøve (OS-020): spørsmål fra Skjold OS som besvares i appen. */
    sporsmal: '/api/app-approve',
  },

  /** Sertifikatlåsing (SKJOLD-SERTIFIKAT-13): rutene og regelen for hva som er lokal adresse. */
  laas: {
    /** Uten innlogging: `{ pin, short, issuer }`. 404 betyr at serveren ikke har egen utsteder. */
    tillit: '/api/trust',
    /** Installasjonens utstedersertifikat. */
    utsteder: '/skjold-ca.crt',
    /** Lokal adresse: privat IP eller navnet på hjemmenettet. Bare slike adresser låses. */
    lokal: (vert: string) => {
      const v = vert.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
      if (v === 'skjold.local') return true;
      const d = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
      if (!d || d.slice(1).some((x) => Number(x) > 255)) return false;
      const [x, y] = [Number(d[1]), Number(d[2])];
      return x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
    },
  },
} as const;
