// PLASSHOLDER (kontrakten Skjold-OS/Studio/INNLOGGING.md, punkt 11).
//
// Alt i innloggingen som venter på servertråden, ligger her og ingen andre steder: hvordan adressene regnes ut fra
// domenet, appens tjenesteadresse og port, rutene hos Skjold og tjenestenavnet. Resten av innloggingslaget og
// skjermene leser bare herfra. Når servertråden har bestemt seg, rettes denne fila; skjermene røres ikke.
// En tom rute betyr at funksjonen mangler: da skjuler skjermene valget.
//
// Ren TypeScript uten React Native, så testene kan lese den.

/** Tjenesten tilgangen gjelder. Kontor, Dokument, Regneark og Presentasjon bruker filene i Skjold Drive. */
export const TJENESTE = 'drive';

/** Porten til appens tjeneste (Skjold Drive) på Skjold-domenet, til Skjold kan oppgi adressen selv. */
export const TJENESTEPORT = 18484;

/** Nøkkelen i lageret Skjold-appene deler. Verdien er domenet slik brukeren skrev det. */
export const DOMENE_NØKKEL = 'skjold.installasjon.v1';

const utenPort = (domene: string) => domene.replace(/:\d+$/, '');

/** Adressen til Skjold OS: domenet slik brukeren skrev det. */
export const osAdresse = (domene: string): string => 'https://' + domene;

/** Adressen til Skjold Cloud: «hjem.» foran domenet, slik appen har gjort. Står det der fra før, settes det ikke én gang til. */
export const cloudAdresse = (domene: string): string => {
  const vert = utenPort(domene);
  return 'https://' + (vert.startsWith('hjem.') ? vert : 'hjem.' + vert);
};

/** Adressen til appens tjeneste: samme vert som Skjold OS, med den faste porten. */
export const tjenesteAdresse = (domene: string): string => `https://${utenPort(domene)}:${TJENESTEPORT}`;

/** Rutene hos Skjold. Stier uten vert; tom streng betyr at ruten ikke finnes ennå. */
export const RUTER = {
  /** F1, på Skjold OS. */
  parStart: '/api/pair-start',
  parClaim: '/api/pair-claim',
  /** F1: siden der brukeren godkjenner. <app> er appens navn, og referansen står etter #pair-. */
  godkjenning: '/mobil/<app>#pair-<ref>',
  /** Kontoen bak tilgangen fra paringen, på appens tjeneste. */
  meg: '/api/me',
  /** F2, F3, F4 og F7, på Skjold Cloud: Skjold logger inn og finner serveren. Valget sendes som login_hint. */
  F2: '/finn-tjeneste',
  F3: '/finn-tjeneste',
  F4: '/finn-tjeneste',
  F7: '/finn-tjeneste',
  /** F6, på Skjold Cloud. */
  F6: '/inn?soknad=1',
  /** F9, på Skjold OS. <app> er tjenestenavnet. */
  F9: '/session/<app>',
  /** Serverens kjennemerke (sertifikatlåsing), på Skjold OS: kjennemerket uten innlogging, og utstedersertifikatet. */
  tillit: '/api/trust',
  utsteder: '/skjold-ca.crt',
} as const;

/** login_hint for valgene hos Skjold. */
export const SKJOLD_METODE = { F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' } as const;

/** Lenken brukeren godkjenner på. Bare referansen står i den, aldri koden eller beviset. */
export const godkjenningsLenke = (domene: string, appnavn: string, ref: string): string =>
  osAdresse(domene) + RUTER.godkjenning.replace('<app>', encodeURIComponent(appnavn)).replace('<ref>', ref);

/** Adressen for F9. Tom når ruten mangler. */
export const utloggingsAdresse = (domene: string): string => (RUTER.F9 ? osAdresse(domene) + RUTER.F9.replace('<app>', TJENESTE) : '');

/** Adressen for F6. Tom når ruten mangler. */
export const kontoAdresse = (domene: string): string => (RUTER.F6 ? cloudAdresse(domene) + RUTER.F6 : '');

/**
 * Er dette en lokal adresse? Sertifikatlåsingen gjelder bare dem: privat IP eller skjold.local. På eget domene
 * gjelder vanlig sertifikatkontroll.
 */
export function erLokal(domene: string): boolean {
  const vert = utenPort(domene.trim().toLowerCase());
  if (vert === 'skjold.local') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(vert);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((del) => Number(del) > 255)) return false;
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}
