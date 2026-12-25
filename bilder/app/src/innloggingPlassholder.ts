// PLASSHOLDER (kontraktens punkt 11 i Skjold-OS/Studio/INNLOGGING.md).
//
// Alt som venter på servertråden står her, og ingen andre steder: regelen fra Skjold-domenet til adressene,
// appens tjenesteadresse og port, rutene hos Skjold og tjenestenavnet. Resten av innloggingslaget og skjermene
// leser bare herfra. Når servertråden er klar, rettes denne fila. Skjermene røres ikke.
//
// En tom rute ('') betyr at funksjonen mangler: laget tilbyr den ikke, og tabellen viser «mangler».
// Ren logikk uten React Native. Testet i test/innloggingPlassholder.test.ts.

/** PLASSHOLDER: tjenestenavnet appen sender til Skjold OS (pair-start, /session/<app>, finn-tjeneste). */
export const APP = 'bilder';
/** PLASSHOLDER: navnet i adressen til godkjenningen (/mobil/<appnavn>). */
export const APPNAVN = 'Bilder';
/** PLASSHOLDER: porten til appens tjeneste hos Skjold OS, til serveren kan oppgi adressen selv. */
export const TJENESTEPORT = 12283;

/** PLASSHOLDER: adressen til Skjold OS. I dag: domenet slik brukeren skrev det. */
export const skjoldOs = (domene: string) => 'https://' + domene;

/** PLASSHOLDER: adressen til Skjold Cloud. I dag: «hjem.» foran domenet. Servertråden avgjør om Cloud og OS er samme sted. */
export const skjoldCloud = (domene: string) => 'https://' + (domene.startsWith('hjem.') ? domene : 'hjem.' + domene);

/** PLASSHOLDER: adressen til appens tjeneste. I dag: samme vert som Skjold OS, med appens faste port. */
export const tjeneste = (domene: string) => skjoldOs(domene) + ':' + TJENESTEPORT;

/** PLASSHOLDER: Skjold OS-adressen for en tjenesteadresse appen alt er koblet til (brukes av F9). Null når den ikke passer. */
export function skjoldOsFraTjeneste(tjenesteUrl: string): string | null {
  const m = /^https:\/\/([^/:?#@]+):([0-9]+)\/?$/.exec(tjenesteUrl.toLowerCase());
  return m && Number(m[2]) === TJENESTEPORT ? 'https://' + m[1] : null;
}

/**
 * PLASSHOLDER: er dette en lokal adresse? Sertifikatlåsingen gjelder bare der: privat IP eller skjold.local.
 * På eget domene gjelder vanlig sertifikatkontroll.
 */
export function erLokalAdresse(vert: string): boolean {
  const v = vert.toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
  if (v === 'skjold.local') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(v);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** PLASSHOLDER: rutene hos Skjold OS (paring finnes i dag) og hos Skjold Cloud. Tom rute = funksjonen mangler. */
export const RUTER = {
  /** F1, paring: POST på Skjold OS. */
  parStart: '/api/pair-start',
  parClaim: '/api/pair-claim',
  /** F1: siden der brukeren godkjenner koden, på Skjold OS. */
  godkjenning: (ref: string) => '/mobil/' + APPNAVN + '#pair-' + ref,
  /** F1: profilen, på appens tjeneste. */
  meg: '/api/me',
  /** F2, F3, F4 og F7: siden hos Skjold Cloud som logger inn og finner serveren. Åpnes i systemets nettleserark. */
  finnTjeneste: '/finn-tjeneste',
  /** F6: søknad om konto, hos Skjold Cloud. */
  opprettKonto: '/inn?soknad=1',
  /** F9: DELETE på Skjold OS med tilgangen som Bearer. */
  session: '/session/' + APP,
  /** Sertifikatlåsing: serverens kjennemerke (uten innlogging) og utstedersertifikatet, på Skjold OS. */
  trust: '/api/trust',
  utsteder: '/skjold-ca.crt',
} as const;

/** PLASSHOLDER: verdien av login_hint for hver funksjon hos Skjold Cloud. Tom = funksjonen mangler. */
export const HINT = { F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' } as const;

/** Adressen appen åpner for F2, F3, F4 og F7. Null når ruten mangler. */
export function finnTjenesteUrl(o: { domene: string; redirectUri: string; state: string; hint: string }): string | null {
  if (!RUTER.finnTjeneste) return null;
  const q = { tjeneste: APP, redirect_uri: o.redirectUri, state: o.state, ...(o.hint ? { login_hint: o.hint } : {}) };
  return skjoldCloud(o.domene) + RUTER.finnTjeneste + '?' + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}
