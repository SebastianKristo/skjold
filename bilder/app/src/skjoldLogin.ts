import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { api, normalizeUrl } from './api';

// «Logg inn med Skjold» (OIDC med PKCE, S256).
//
// Telefon og nettbrett: appen henter GET /api/auth/skjold/config fra serveren ({issuer, client_id,
// authorization_endpoint, scope, app_redirect_uri}), lager code_verifier og code_challenge, og åpner
// innloggingen hos Skjold-ID i systemets nettleserark. Skjold-ID sender brukeren tilbake til
// app_redirect_uri (skjoldbilder://auth) med ?code=…&state=…, og appen bytter koden hos serveren med
// POST /api/auth/skjold/app {code, code_verifier, redirect_uri} → {token, user}.
// Web: siden går til /api/auth/skjold/login?return_to=/ og serveren setter økten som informasjonskapsel.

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

export async function loginWithSkjold(serverUrl: string): Promise<'ok' | 'cancelled'> {
  const base = normalizeUrl(serverUrl);
  if (Platform.OS === 'web') {
    // Serveren godtar bare en sti her (ikke en hel adresse), så web-appen må komme fra samme server.
    window.location.href = `${base}/api/auth/skjold/login?return_to=${encodeURIComponent('/')}`;
    return 'ok';
  }
  const cfg = await api.skjoldConfig(base);
  if (!cfg.enabled || !cfg.clientId || !cfg.authorizationEndpoint) throw new Error('«Logg inn med Skjold» er ikke slått på på serveren. Koble serveren til Skjold Cloud først.');
  const { verifier, challenge } = await pkcePair();
  const state = base64url(Crypto.getRandomBytes(16));
  const returnTo = cfg.appRedirectUri || Linking.createURL('auth');
  const params: Record<string, string> = {
    response_type: 'code', client_id: cfg.clientId, redirect_uri: returnTo, scope: cfg.scope || 'openid profile email',
    state, code_challenge: challenge, code_challenge_method: 'S256',
  };
  const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const url = `${cfg.authorizationEndpoint}${cfg.authorizationEndpoint.includes('?') ? '&' : '?'}${qs}`;
  const res = await WebBrowser.openAuthSessionAsync(url, returnTo);
  if (res.type !== 'success') return 'cancelled';
  const q = Linking.parse(res.url).queryParams ?? {};
  if (q.error) throw new Error(String(q.error_description ?? q.error));
  if (String(q.state ?? '') !== state) throw new Error('Innloggingen ble avbrutt (feil state). Prøv igjen.');
  const code = String(q.code ?? '');
  if (!code) throw new Error('Fikk ingen kode fra Skjold-ID.');
  await api.skjoldExchange(base, code, verifier, returnTo);
  return 'ok';
}
