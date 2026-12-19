// «Logg inn med Skjold» uten serveradresse: Skjold Cloud finner serveren som er koblet til kontoen.
// Ren logikk uten React Native, så den kan testes. Samme fil i Drive, Bilder, Kontor og Notat; her for Skjold Skriv.
//
// Kontrakten (Skjold Cloud):
//   GET https://hjem.skjold-lab.com/finn-tjeneste?tjeneste=<drive|bilder|musikk|notat|skriv>&redirect_uri=<skjema>://finn&state=<s>
// Cloud logger inn med passkey hvis det trengs, og lar brukeren velge hvis kontoen har flere servere. Så sender den
// appen tilbake til <skjema>://finn?server=<adresse>&navn=<navn>&state=<s>, eller ?error=ingen|avbrutt&state=<s>.

export const SKJOLD_CLOUD = 'https://hjem.skjold-lab.com';

/** Tjenesten appen leter etter. Skriv-appen bruker «skriv». */
export type Tjeneste = 'drive' | 'bilder' | 'musikk' | 'notat' | 'skriv';

export type FinnSvar =
  | { type: 'server'; server: string; navn: string }
  | { type: 'ingen' }
  | { type: 'avbrutt' }
  | { type: 'feil'; melding: string };

/** Adressen Cloud sender appen tilbake til: appens eget skjema med stien «finn». */
export const finnRedirect = (skjema: string) => `${skjema}://finn`;

/** Adressen appen åpner i nettleserarket. */
export function finnTjenesteUrl(o: { tjeneste: Tjeneste; redirectUri: string; state: string; cloud?: string; metode?: string }): string {
  const cloud = (o.cloud ?? SKJOLD_CLOUD).replace(/\/+$/, '');
  const q = { tjeneste: o.tjeneste, redirect_uri: o.redirectUri, state: o.state, ...(o.metode ? { login_hint: o.metode } : {}) };
  return `${cloud}/finn-tjeneste?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

function les(url: string): Record<string, string> {
  const i = url.indexOf('?');
  if (i < 0) return {};
  let s = url.slice(i + 1);
  const h = s.indexOf('#');
  if (h >= 0) s = s.slice(0, h);
  const ut: Record<string, string> = {};
  for (const del of s.split('&')) {
    if (!del) continue;
    const [k = '', ...v] = del.split('=');
    try {
      ut[decodeURIComponent(k.replace(/\+/g, ' '))] = decodeURIComponent(v.join('=').replace(/\+/g, ' '));
    } catch {
      /* ødelagt koding: hopp over */
    }
  }
  return ut;
}

/** Bare http(s) uten brukernavn eller passord i adressen. Gir adressen uten / til slutt, eller null. */
export function rensServer(server: string): string | null {
  const s = server.trim();
  if (!/^https?:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i.test(s)) return null;
  return s.replace(/\/+$/, '');
}

/** Tolker adressen Cloud sendte appen tilbake til. `state` er den appen sendte. */
export function tolkFinnSvar(url: string, state: string): FinnSvar {
  const q = les(url);
  if (!state || q.state !== state) return { type: 'feil', melding: 'Svaret fra Skjold Cloud passet ikke (feil state). Prøv igjen.' };
  if (q.error === 'ingen') return { type: 'ingen' };
  if (q.error === 'avbrutt') return { type: 'avbrutt' };
  if (q.error) return { type: 'feil', melding: `Skjold Cloud svarte med en feil (${q.error}). Prøv igjen, eller skriv adressen selv.` };
  const server = rensServer(q.server ?? '');
  if (!server) return { type: 'feil', melding: 'Skjold Cloud sendte ingen gyldig serveradresse. Skriv adressen selv.' };
  return { type: 'server', server, navn: q.navn ?? '' };
}

/** Meldingen når kontoen ikke har tjenesten koblet til Skjold Cloud. */
export const ingenMelding = (produkt: string) =>
  `Fant ingen ${produkt} på Skjold-kontoen din. Skriv adressen til serveren selv.`;
