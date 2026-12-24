import { Platform, NativeModules } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { api, normalizeUrl } from './api';
import { finnRedirect, tolkFinnSvar, type FinnSvar, type Tjeneste } from './finnTjeneste';
import { finnTjenesteUrl, skjoldCloud } from './innloggingPlassholder';

// «Logg inn med Skjold» (OIDC med PKCE, S256).
//
// Telefon og nettbrett: appen henter GET /api/auth/skjold/config fra serveren ({issuer, client_id,
// authorization_endpoint, scope, app_redirect_uri}), lager code_verifier og code_challenge, og åpner
// innloggingen hos Skjold-ID i systemets nettleserark. Skjold-ID sender brukeren tilbake til
// app_redirect_uri (skjoldbilder://auth) med ?code=…&state=…, og appen bytter koden hos serveren med
// POST /api/auth/skjold/app {code, code_verifier, redirect_uri} → {token, user}.
// Web: siden går til /api/auth/skjold/login?return_to=/ og serveren setter økten som informasjonskapsel.
//
// «Logg inn med passkey» (universell Skjold-passkey, når serveren er koblet til Skjold Cloud): samme flyt, men med
// login_hint=passkey. Skjold Cloud ber da om passkeyen med en gang (Face ID/Touch ID) og sender koden rett tilbake.
// Passkeyen hører til installasjonens domene og brukes på Skjold Cloud sin side i nettleserarket, så appen trenger ikke
// associated domains (webcredentials) for dette.

/** Adressen Skjold sender appen tilbake til (iOS og Android). Skjold Cloud godtar app-adresser som denne. */
export const APP_REDIRECT_URI = 'skjoldbilder://auth';

/** Adressen Skjold Cloud sender appen tilbake til når den har funnet serveren («Logg inn med Skjold» uten adresse). */
export const FINN_REDIRECT_URI = finnRedirect('skjoldbilder');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

export async function pkcePair() {
  const verifier = base64url(Crypto.getRandomBytes(32));
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/** Innloggingen hos Skjold i systemets nettleserark (iOS og Android). Gir koden og code_verifier. */
async function authorizeInApp(base: string, passkey = false, metode = ''): Promise<{ code: string; verifier: string; redirectUri: string } | null> {
  const cfg = await api.skjoldConfig(base);
  if (!cfg.enabled || !cfg.clientId || !cfg.authorizationEndpoint) throw new Error('«Logg inn med Skjold» er ikke slått på på serveren. Koble serveren til Skjold Cloud først.');
  const { verifier, challenge } = await pkcePair();
  const state = base64url(Crypto.getRandomBytes(16));
  // Alltid skjoldbilder://auth, også i utviklingsbygg (Linking.createURL ville gitt exp://…, som Skjold ikke kjenner).
  const returnTo = APP_REDIRECT_URI;
  const params: Record<string, string> = {
    response_type: 'code', client_id: cfg.clientId, redirect_uri: returnTo, scope: cfg.scope || 'openid profile email',
    state, code_challenge: challenge, code_challenge_method: 'S256',
    // bare til Skjold Cloud (serveren sier passkey: true), andre utstedere ville lest det som et brukernavn
    ...(cfg.passkey && (passkey || metode || Platform.OS === 'ios' || Platform.OS === 'android') ? { login_hint: passkey || !metode ? 'passkey' : metode } : {}),
  };
  const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const url = `${cfg.authorizationEndpoint}${cfg.authorizationEndpoint.includes('?') ? '&' : '?'}${qs}`;
  const res = await openSkjoldSession(url, returnTo, browserOptions);
  if (res.type !== 'success') return null;
  const q = Linking.parse(res.url).queryParams ?? {};
  if (q.error) throw new Error(String(q.error_description ?? q.error));
  if (String(q.state ?? '') !== state) throw new Error('Innloggingen ble avbrutt (feil state). Prøv igjen.');
  const code = String(q.code ?? '');
  if (!code) throw new Error('Fikk ingen kode fra Skjold-ID.');
  return { code, verifier, redirectUri: returnTo };
}

/** «Logg inn med Skjold», eller med `passkey` «Logg inn med passkey» (den universelle Skjold-passkeyen, ett trykk). */
export async function loginWithSkjold(serverUrl: string, passkey = false, metode = ''): Promise<'ok' | 'cancelled'> {
  const base = normalizeUrl(serverUrl);
  if (Platform.OS === 'web') {
    // Serveren godtar bare en sti her (ikke en hel adresse), så web-appen må komme fra samme server.
    window.location.href = `${base}/api/auth/skjold/login?${passkey ? 'passkey=1&' : metode ? 'metode=' + encodeURIComponent(metode) + '&' : ''}return_to=${encodeURIComponent('/')}`;
    return 'ok';
  }
  const r = await authorizeInApp(base, passkey, metode);
  if (!r) return 'cancelled';
  await api.skjoldExchange(base, r.code, r.verifier, r.redirectUri);
  return 'ok';
}

/** «Koble til Skjold-konto»: legg Skjold til på den innloggede (lokale) kontoen. */
export async function linkSkjoldAccount(): Promise<'ok' | 'cancelled'> {
  if (Platform.OS === 'web') {
    window.location.href = await api.skjoldLinkUrl('/innstillinger');
    return 'ok';
  }
  const r = await authorizeInApp(api.serverUrl);
  if (!r) return 'cancelled';
  await api.skjoldLinkExchange(r.code, r.verifier, r.redirectUri);
  return 'ok';
}

const browserOptions = { preferEphemeralSession: Platform.OS === 'ios' };

/**
 * På iOS må servervalg og autorisasjon skje i samme private økt.
 * `domene` er Skjold-domenet fra innloggingslaget. Adressen til Skjold Cloud og ruten står i plassholderfila.
 */
export async function finnMedSkjold(tjeneste: Tjeneste, metode = 'valg', domene: string): Promise<FinnSvar | { type: 'innlogget' }> {
  const state = base64url(Crypto.getRandomBytes(16));
  const pair = (Platform.OS === 'ios' || Platform.OS === 'android') && tjeneste === 'bilder' ? await pkcePair() : null;
  const hint = pair && metode === 'valg' ? 'passkey' : metode;
  const SKJOLD_CLOUD = skjoldCloud(domene);
  const url = finnTjenesteUrl({ domene, redirectUri: FINN_REDIRECT_URI, state, hint });
  if (!url) throw new Error('Innloggingen er ikke klar hos Skjold ennå.');
  const res = await openSkjoldSession(pair ? url + '&code_challenge=' + pair.challenge : url, FINN_REDIRECT_URI, browserOptions);
  if (res.type !== 'success') return { type: 'avbrutt' };
  if (pair && res.url.startsWith(APP_REDIRECT_URI + '?')) {
    const q = Linking.parse(res.url).queryParams ?? {};
    const svar = tolkFinnSvar(res.url, state);
    if (svar.type !== 'server') return svar;
    if (q.state !== state || q.iss !== SKJOLD_CLOUD || typeof q.code !== 'string' || !q.code ||
        !svar.server.startsWith('https://')) throw new Error('Ugyldig innloggingssvar fra Skjold.');
    const cfg = await api.skjoldConfig(svar.server);
    if (!cfg.enabled || cfg.clientId !== q.client_id || !cfg.authorizationEndpoint?.startsWith(SKJOLD_CLOUD + '/')) {
      throw new Error('Bilder-serveren stemmer ikke med Skjold-kontoen.');
    }
    await api.skjoldExchange(svar.server, q.code, pair.verifier, APP_REDIRECT_URI);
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
