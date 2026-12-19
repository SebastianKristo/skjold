// «Logg inn med Skjold» uten serveradresse: Skjold Cloud finner Notat-serveren som er koblet til kontoen.
// Ren logikk uten nettleser eller app, så den kan testes. Samme kontrakt som Drive, Bilder og Kontor
// (kontor/app/src/finnTjeneste.ts).
//
// Kontrakten (Skjold Cloud):
//   GET https://hjem.skjold-lab.com/finn-tjeneste?tjeneste=notat&redirect_uri=skjoldnotat://finn&state=<s>
// Cloud logger inn med passkey hvis det trengs, og lar brukeren velge hvis kontoen har flere servere. Så sender den
// appen tilbake til skjoldnotat://finn?server=<adresse>&navn=<navn>&state=<s>, eller ?error=ingen|avbrutt&state=<s>.

export const SKJOLD_CLOUD = 'https://hjem.skjold-lab.com';

/** Adressen Cloud sender appen tilbake til: appens eget skjema med stien «finn». */
export const finnRedirect = skjema => `${skjema}://finn`;

/** Adressen appen åpner i innloggingsvinduet. */
export function finnTjenesteUrl({ tjeneste = 'notat', redirectUri, state, metode, cloud = SKJOLD_CLOUD }) {
  const q = { tjeneste, redirect_uri: redirectUri, state, ...(metode ? { login_hint: metode } : {}) };
  return `${cloud.replace(/\/+$/, '')}/finn-tjeneste?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

function les(url) {
  const i = url.indexOf('?');
  if (i < 0) return {};
  let s = url.slice(i + 1);
  const h = s.indexOf('#');
  if (h >= 0) s = s.slice(0, h);
  const ut = {};
  for (const del of s.split('&')) {
    if (!del) continue;
    const [k = '', ...v] = del.split('=');
    try { ut[decodeURIComponent(k.replace(/\+/g, ' '))] = decodeURIComponent(v.join('=').replace(/\+/g, ' ')); } catch { /* ødelagt koding: hopp over */ }
  }
  return ut;
}

/** Bare http(s) uten brukernavn eller passord i adressen. Gir adressen uten / til slutt, eller null. */
export function rensServer(server) {
  const s = String(server || '').trim();
  if (!/^https?:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i.test(s)) return null;
  return s.replace(/\/+$/, '');
}

/** Tolker adressen Cloud sendte appen tilbake til. `state` er den appen sendte. */
export function tolkFinnSvar(url, state) {
  const q = les(String(url || ''));
  if (!state || q.state !== state) return { type: 'feil', melding: 'Svaret fra Skjold Cloud passet ikke (feil state). Prøv igjen.' };
  if (q.error === 'ingen') return { type: 'ingen' };
  if (q.error === 'avbrutt') return { type: 'avbrutt' };
  if (q.error) return { type: 'feil', melding: `Skjold Cloud svarte med en feil (${q.error}). Prøv igjen, eller skriv adressen selv.` };
  const server = rensServer(q.server);
  if (!server) return { type: 'feil', melding: 'Skjold Cloud sendte ingen gyldig serveradresse. Skriv adressen selv.' };
  return { type: 'server', server, navn: q.navn || '' };
}

/** Meldingen når kontoen ikke har Notat koblet til Skjold Cloud. */
export const ingenMelding = 'Fant ingen Skjold Notat-server på Skjold-kontoen din. Skriv adressen til serveren selv.';
