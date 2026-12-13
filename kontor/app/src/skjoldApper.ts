// Lages av scripts/appvelger/lag-appvelger.mjs (tabellen APP_LENKER). Ikke endre for hånd.
// Skjold-appene på telefon og nettbrett: skjemaet som åpner appen, bundle-ID (iOS) og pakkenavn (Android).
// Appvelgeren åpner appen når den er installert (Linking.canOpenURL), ellers nettadressen fra /api/apps.

export interface SkjoldAppLenke {
  /** Skjemaet som åpner appen (`<skjema>://`). */
  skjema: string;
  /** Andre skjemaer som også åpner tjenesten (prøves etter det første). */
  reserve?: string[];
  ios: string;
  android: string;
  mac?: string;
}

export const SKJOLD_APP_LENKER: Record<string, SkjoldAppLenke> = {
  musikk: { skjema: 'skjoldklang', ios: 'no.kristo.skjold.musikk', android: 'no.kristo.skjold.musikk' },
  media: { skjema: 'skjoldmedia', ios: 'no.kristo.skjold.media.app', android: 'no.kristo.skjold.media', mac: 'no.kristo.skjold.media.mac' },
  bilder: { skjema: 'skjoldbilder', ios: 'no.kristo.skjold.bilder', android: 'no.kristo.skjold.bilder' },
  drive: { skjema: 'skjolddrive', ios: 'no.kristo.skjold.drive', android: 'no.kristo.skjold.drive' },
  kontor: { skjema: 'skjoldkontor', ios: 'no.kristo.skjold.kontor', android: 'no.kristo.skjold.kontor', reserve: ['skjolddokument', 'skjoldregneark', 'skjoldpresentasjon'] },
  skriv: { skjema: 'skjoldskriv', ios: 'no.kristo.skjold.skriv', android: 'no.kristo.skjold.skriv' },
  notat: { skjema: 'skjoldnotat', ios: 'no.kristo.skjold.notat', android: 'no.kristo.skjold.notat' },
  lab: { skjema: 'homelab', ios: 'no.kristo.finanshub', android: 'no.kristo.finanshub' },
  kalender: { skjema: 'kalender', ios: 'no.kristo.kalender', android: 'no.kristo.kalender' },
};

/** Alle skjemaene (LSApplicationQueriesSchemes på iOS og <queries> på Android, så appen får spørre om dem). */
export const SKJOLD_SKJEMAER: string[] = ['skjoldklang', 'skjoldmedia', 'skjoldbilder', 'skjolddrive', 'skjoldkontor', 'skjolddokument', 'skjoldregneark', 'skjoldpresentasjon', 'skjoldskriv', 'skjoldnotat', 'homelab', 'kalender'];

/** Adressene som åpner appen for en tjeneste, i den rekkefølgen de prøves. Tom liste: bare nettsiden. */
export function skjoldAppAdresser(id: string): string[] {
  const l = SKJOLD_APP_LENKER[id];
  return l ? [l.skjema, ...(l.reserve ?? [])].map((s) => `${s}://`) : [];
}
