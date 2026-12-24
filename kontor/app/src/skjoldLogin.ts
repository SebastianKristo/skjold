import { Platform, NativeModules } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { api, normalizeUrl } from './api';
import { finnRedirect, tolkFinnSvar, type FinnSvar, type Tjeneste } from './finnTjeneste';
import { base64url } from './drive';
import { redirectUri } from './logikk/variant';
import { VARIANT } from './variant';

// «Logg inn med Skjold» (OIDC med PKCE, S256), som i Skjold Drive-appen (kopi av drive/app/src/skjoldLogin.ts med
// appens egen adresse tilbake: skjolddokument://auth, skjoldregneark://auth, skjoldpresentasjon://auth eller
// skjoldkontor://auth).
//
// Telefon og nettbrett: appen henter GET /api/auth/skjold/config fra serveren ({enabled, issuer, client_id,
// authorization_endpoint, scope, app_redirect_uris}), lager code_verifier og code_challenge, og åpner innloggingen hos Skjold i systemets nettleserark.
// Skjold sender brukeren tilbake til <skjema>://auth?code=…&state=…, og appen bytter koden hos serveren med
// POST /api/auth/skjold/app {code, code_verifier, redirect_uri} → {token, user}.
// Web: siden går til /api/auth/skjold/login?return_to=/ og serveren setter økten som informasjonskapsel.

/** Adressen Skjold sender appen tilbake til (iOS og Android). Skjold Cloud godtar app-skjemaer som starter med «skjold». */
export const APP_REDIRECT_URI = redirectUri(VARIANT);

/** Adressen Skjold Cloud sender appen tilbake til når den har funnet serveren («Logg inn med Skjold» uten adresse). */
export const FINN_REDIRECT_URI = finnRedirect(VARIANT.skjema);

WebBrowser.maybeCompleteAuthSession();

export async function pkcePair() {
  const verifier = base64url(Crypto.getRandomBytes(32));
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/**
 * «Logg inn med Skjold». Med `passkey` (standard) ber appen om den universelle Skjold-passkeyen (login_hint=passkey):
 * er du alt logget inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen med en gang.
 */
export async function loginWithSkjold(serverUrl: string, passkey = false, metode = ''): Promise<'ok' | 'cancelled'> {
  const base = normalizeUrl(serverUrl);
  if (Platform.OS === 'web') {
    window.location.href = `${base}/api/auth/skjold/login?${passkey ? 'passkey=1&' : metode ? 'metode=' + encodeURIComponent(metode) + '&' : ''}return_to=${encodeURIComponent('/')}`;
    return 'ok';
  }
  const cfg = await api.client.skjoldConfig(base).catch(() => null);
  if (!cfg?.enabled || !cfg.clientId || !cfg.authorizationEndpoint) {
    throw new Error('«Logg inn med Skjold» er ikke slått på på serveren. Koble serveren til Skjold Cloud først.');
  }
  // Serveren sier hvilke app-adresser den har registrert hos Skjold Cloud (app_redirect_uris).
  if (cfg.appRedirectUris.length && !cfg.appRedirectUris.includes(APP_REDIRECT_URI)) {
    throw new Error(`Serveren har ikke registrert appen hos Skjold. Oppdater Skjold Drive på serveren (${VARIANT.navn} kom i en nyere versjon) og koble den til Skjold Cloud på nytt.`);
  }
  const { verifier, challenge } = await pkcePair();
  const state = base64url(Crypto.getRandomBytes(16));
  const params: Record<string, string> = {
    response_type: 'code', client_id: cfg.clientId, redirect_uri: APP_REDIRECT_URI, scope: cfg.scope || 'openid profile email',
    state, code_challenge: challenge, code_challenge_method: 'S256',
    // bare til Skjold Cloud (Drive sier passkey: true), andre utstedere ville lest det som et brukernavn
    ...(cfg.passkey && (passkey || metode || Platform.OS === 'ios' || Platform.OS === 'android') ? { login_hint: passkey || !metode ? 'passkey' : metode } : {}),
  };
  const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const url = `${cfg.authorizationEndpoint}${cfg.authorizationEndpoint.includes('?') ? '&' : '?'}${qs}`;
  // Alltid appens egen adresse, også i utviklingsbygg (Linking.createURL ville gitt exp://…, som Skjold ikke kjenner).
  const res = await openSkjoldSession(url, APP_REDIRECT_URI, browserOptions);
  if (res.type !== 'success') return 'cancelled';
  const q = Linking.parse(res.url).queryParams ?? {};
  if (q.error) throw new Error(String(q.error_description ?? q.error));
  if (String(q.state ?? '') !== state) throw new Error('Innloggingen ble avbrutt (feil state). Prøv igjen.');
  const code = String(q.code ?? '');
  if (!code) throw new Error('Fikk ingen kode fra Skjold.');
  const r = await api.client.skjoldApp(base, code, verifier, APP_REDIRECT_URI);
  await api.saveSession(base, r.token, r.user);
  return 'ok';
}

const browserOptions = { preferEphemeralSession: Platform.OS === 'ios' };

/** På iOS må servervalg og autorisasjon skje i samme private økt. */
export async function finnMedSkjold(tjeneste: Tjeneste, metode = 'valg', SKJOLD_CLOUD = '', rute = ''): Promise<FinnSvar | { type: 'innlogget' }> {
  // Adressen til Skjold Cloud og ruten kommer fra innloggingslaget (src/innlogging/plassholder.ts).
  if (!SKJOLD_CLOUD.startsWith('https://') || !rute.startsWith('/')) throw new Error('Mangler Skjold-domene.');
  const state = base64url(Crypto.getRandomBytes(16));
  const pair = (Platform.OS === 'ios' || Platform.OS === 'android') && tjeneste === 'drive' ? await pkcePair() : null;
  const hint = pair && metode === 'valg' ? 'passkey' : metode;
  const spørring = { tjeneste, redirect_uri: FINN_REDIRECT_URI, state, ...(hint ? { login_hint: hint } : {}) };
  const url = `${SKJOLD_CLOUD}${rute}?${Object.entries(spørring).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
  const res = await openSkjoldSession(pair ? url + '&code_challenge=' + pair.challenge : url, FINN_REDIRECT_URI, browserOptions);
  if (res.type !== 'success') return { type: 'avbrutt' };
  if (pair && res.url.startsWith(APP_REDIRECT_URI + '?')) {
    const q = Linking.parse(res.url).queryParams ?? {};
    const svar = tolkFinnSvar(res.url, state);
    if (svar.type !== 'server') return svar;
    if (q.state !== state || q.iss !== SKJOLD_CLOUD || typeof q.code !== 'string' || !q.code ||
        !svar.server.startsWith('https://')) throw new Error('Ugyldig innloggingssvar fra Skjold.');
    const cfg = await api.client.skjoldConfig(svar.server);
    if (!cfg.enabled || cfg.clientId !== q.client_id || !cfg.authorizationEndpoint?.startsWith(SKJOLD_CLOUD + '/')) {
      throw new Error('Drive-serveren stemmer ikke med Skjold-kontoen.');
    }
    const r = await api.client.skjoldApp(svar.server, q.code, pair.verifier, APP_REDIRECT_URI);
    await api.saveSession(svar.server, r.token, r.user);
    return { type: 'innlogget' };
  }
  return tolkFinnSvar(res.url, state);
}


// null betyr at innloggingen krever interaksjon i nettleseren. Respekter avbrudd.
async function openSkjoldSession(url: string, callback: string, options: WebBrowser.AuthSessionOpenOptions, native = true) {
  if (native && Platform.OS === 'android' && NativeModules.SkjoldPasskey) {
    const result: string | null = await NativeModules.SkjoldPasskey.login(url, callback);
    if (result === '') return { type: 'cancel' as const };
    if (result) return { type: 'success' as const, url: result };
  }
  return WebBrowser.openAuthSessionAsync(url, callback, options);
}
