// Google Kalender med ett klikk: Skjold Cloud er OAuth-megler (Google-megleren i skjold/sky, README «Google Kalender med ett klikk»).
//
// Brukes når Skjoldlab er koblet til Skjold Cloud og administratoren IKKE har lagt inn en egen Google-klient (GOOGLE_CLIENT_ID).
// Da lager ingen i husstanden noe i Google Cloud: Skjold Cloud har én Google-klient og står for innloggingen.
//   start   POST <Cloud>/api/cloud/servers/<id>/google/start {return_url, scopes, login_hint?, mellomside: true} → {url}
//           url er mellomsiden i Skjold Cloud (<Cloud>/google/fortsett?state=…), som viser brukeren hvilken server og eier som ber
//           om tilgang før Google. Eldre Skjold Cloud kjenner ikke mellomside og gir samtykkesiden hos Google direkte.
//   claim   POST …/google/claim {code} → {refresh_handle, email, scopes}  (koden kommer tilbake som ?google_code= i nettleseren)
//   token   POST …/google/token {refresh_handle} → {access_token, expires_in, scope}
//   fjern   DELETE …/google/<gr_id> {refresh_handle}
//   konto   POST …/google/konto-token {sub, return_url?} → {access_token, expires_in, scope, email}
//           Google Kalender fra Skjold-kontoen: brukeren har koblet Google én gang i Skjold Cloud (konto-siden) og gitt Skjoldlab
//           tilgang. sub er Skjold-kontoen brukeren har koblet i Skjoldlab (server/cloud/konto.js). Uten tilgang: 403
//           consent_required med {connected, url} til samtykkesiden i Skjold Cloud. Refresh-tokenet blir i Skjold Cloud.
// Alle kallene bruker Skjoldlabs egen nøkkel i Skjold Cloud (Basic server_id:server_secret, lagret kryptert i kv 'skjold_cloud' av
// server/cloud/kobling.js). Refresh-tokenet og Googles klienthemmelighet blir i Skjold Cloud. Skjoldlab lagrer bare håndtaket,
// kryptert per bruker (sealSecret i birthdays.js). Håndtaket, nøkkelen og tokenene logges aldri og sendes aldri til nettleseren.
import { kv, OWNER } from '../db.js';
import { openSecret } from '../settings.js';
import { cloudUrl, hentFraCloud } from '../cloud/kobling.js';
import { alleAdresser } from '../cloud/adresser.js';

/** Stien Skjold Cloud sender nettleseren tilbake til (med ?state=…&google_code=…). */
export const MEGLER_CALLBACK = '/api/birthdays/google/cloud-callback';

/** Koblingen til Skjoldlab i Skjold Cloud med hemmeligheten åpnet, eller null. Leser kv direkte (samme form som kobling.js). */
function labKobling() {
  const s = kv.get(OWNER, 'skjold_cloud', null);
  const k = s && typeof s === 'object' ? s.servere?.lab : null;
  if (!k?.serverId) return null;
  const hemmelighet = openSecret(k.hemmelighet);
  return hemmelighet ? { serverId: String(k.serverId), hemmelighet, base: cloudUrl(s) } : null;
}
/** Kan brukerne koble Google Kalender via Skjold Cloud nå? */
export const meglerKlar = () => !!labKobling();

const feil = (melding, status, code) => Object.assign(new Error(melding), { status, ...(code ? { code } : {}) });

async function kall(method, sti, body) {
  const k = labKobling();
  if (!k) throw feil('Skjoldlab er ikke koblet til Skjold Cloud. Admin kobler den til under Konto og sikkerhet → Skjold Cloud.', 409);
  let r;
  try {
    r = await hentFraCloud(`${k.base}/api/cloud/servers/${encodeURIComponent(k.serverId)}/google/${sti}`, {
      method, signal: AbortSignal.timeout(15_000),
      headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${k.serverId}:${k.hemmelighet}`).toString('base64')}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw feil(`Fikk ikke kontakt med Skjold Cloud (${String(e?.cause?.code ?? e?.name ?? 'nettfeil')})`, 502);
  }
  let data = {};
  try { data = (await r.json()) ?? {}; } catch { /* tomt svar */ }
  if (r.ok) return data;
  // Feilteksten fra Skjold Cloud har aldri hemmeligheter. 401 = nøkkelen er ikke gyldig lenger (koblet fra i Skjold Cloud).
  const tekst = r.status === 401 ? 'Skjold Cloud kjenner ikke igjen Skjoldlab lenger. Admin må koble Skjoldlab til Skjold Cloud på nytt.'
    : String(data.error_description || data.error || `Skjold Cloud svarte ${r.status}`).slice(0, 300);
  const e = feil(tekst, r.status === 401 ? 409 : r.status >= 500 ? 502 : r.status, data.error);
  // Samtykke kreves (Google Kalender fra Skjold-kontoen): adressen til samtykkesiden, bare når den ligger på Skjold Cloud
  if (data.error === 'consent_required') {
    const url = String(data.url ?? '');
    Object.assign(e, { connected: !!data.connected, samtykkeUrl: url.startsWith(`${k.base}/google/konto?`) ? url : null });
  }
  throw e;
}

/** Adressen nettleseren skal tilbake til: den brukeren er på, når den er meldt til Skjold Cloud, ellers den offentlige. */
export async function returBase(origin) {
  const o = (u) => { try { return new URL(u).origin; } catch { return ''; } };
  const a = (await alleAdresser()).lab;
  const meldt = [a.remote, ...(a.local ?? [])].map(o).filter(Boolean);
  return meldt.find((x) => x === o(origin)) ?? meldt[0] ?? null;
}

/** → url til mellomsiden i Skjold Cloud (eller samtykkesiden hos Google fra eldre Skjold Cloud). */
export async function meglerStart({ returnUrl, scopes, loginHint }) {
  const d = await kall('POST', 'start', { return_url: returnUrl, scopes, mellomside: true, ...(loginHint ? { login_hint: loginHint } : {}) });
  const url = String(d.url ?? '');
  // Godta bare mellomsiden på den Skjold Cloud vi er koblet til, eller Google direkte (eldre Skjold Cloud)
  const base = labKobling()?.base;
  const mellom = !!base && url.startsWith(`${base}/google/fortsett?`);
  if (!mellom && !/^https:\/\/accounts\.google\.com\//.test(url)) throw feil('Skjold Cloud ga ingen gyldig Google-adresse', 502);
  return url;
}
/** Engangskoden fra ?google_code= → {handle, email, scopes} */
export async function meglerClaim(code) {
  const d = await kall('POST', 'claim', { code: String(code ?? '') });
  if (!/^gr_[a-z2-7]{16}\.[A-Za-z0-9]{40}$/.test(String(d.refresh_handle ?? ''))) throw feil('Skjold Cloud ga ikke noe gyldig håndtak', 502);
  return { handle: d.refresh_handle, email: d.email ? String(d.email) : null, scopes: Array.isArray(d.scopes) ? d.scopes.map(String) : [] };
}
/** → {access_token, expires_in, scope}. Feil med code 'invalid_grant' betyr at tilgangen er borte (koble til på nytt). */
export async function meglerToken(handle) {
  const d = await kall('POST', 'token', { refresh_handle: handle });
  if (!d.access_token) throw feil('Skjold Cloud ga ikke noe tilgangstoken', 502);
  return d;
}
/** Trekker tilbake tilgangen hos Google (via Skjold Cloud) og glemmer håndtaket der. */
export async function meglerFjern(handle) {
  const id = String(handle ?? '').split('.')[0];
  if (!/^gr_[a-z2-7]{16}$/.test(id)) return;
  await kall('DELETE', id, { refresh_handle: handle });
}
/** Google Kalender fra Skjold-kontoen: tilgangstoken for Skjold-kontoen `sub` → {access_token, expires_in, scope, email}.
 *  Feil med code 'consent_required' (med samtykkeUrl og connected) betyr at brukeren må gi Skjoldlab tilgang i Skjold Cloud;
 *  'invalid_grant' betyr at Google-koblingen på kontoen er borte. */
export async function meglerKontoToken(sub, returnUrl) {
  const d = await kall('POST', 'konto-token', { sub: String(sub ?? ''), ...(returnUrl ? { return_url: returnUrl } : {}) });
  if (!d.access_token) throw feil('Skjold Cloud ga ikke noe tilgangstoken', 502);
  return { access_token: String(d.access_token), expires_in: Number(d.expires_in) || 3600, scope: d.scope ? String(d.scope) : null, email: d.email ? String(d.email) : null };
}
