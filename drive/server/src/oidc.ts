import { createHash, createPublicKey, timingSafeEqual, verify as cryptoVerify, type JsonWebKey } from 'node:crypto';
import type { Ctx } from './context.js';
import { randomKey } from './auth.js';
import { GODKJENN_SCOPE, type SkjoldTokens } from './godkjenn.js';

/**
 * «Logg inn med Skjold»: en generisk OpenID Connect-klient (authorization code + PKCE S256 + nonce).
 * Utstederen er Skjold-hjem (standard https://hjem.skjold-lab.com), men alt hentes fra discovery,
 * så andre OIDC-utstedere virker også.
 *
 * Klient-ID og hemmelighet kommer fra OIDC_CLIENT_ID/OIDC_CLIENT_SECRET, eller fra koblingen til
 * Skjold Cloud (lagres i innstillingen «cloud»).
 */
export interface OidcClientConfig {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  /** Klienten kommer fra koblingen til Skjold Cloud (ikke OIDC_CLIENT_ID). */
  cloud?: boolean;
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
  revocation_endpoint?: string;
  scopes_supported?: string[];
}

/** Scopes vi ber om: skjold.godkjenn bare når utstederen (Skjold Cloud) har det. */
export const oidcScope = (d: Pick<Discovery, 'scopes_supported'> | null | undefined) =>
  d?.scopes_supported?.includes(GODKJENN_SCOPE) ? `openid profile email ${GODKJENN_SCOPE}` : 'openid profile email';

export interface OidcIdentity {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  /** Skjold-økten (`sid` i id_token). Brukes av felles utlogging. */
  sid?: string;
  /** Barneprofil i Skjold-familien (`barn` i id_token). */
  barn?: boolean;
  /** `skjold_rolle` i id_token: «voksen» eller «barn». */
  skjold_rolle?: string;
  /** Tokenene fra innloggingen (refresh_token med skjold.godkjenn). Lagres aldri i klartekst. */
  tokens?: SkjoldTokens;
}

export class OidcError extends Error {}

const discoveryCache = new Map<string, { at: number; d: Discovery }>();
const jwksCache = new Map<string, { at: number; keys: JsonWebKey[] }>();

export async function oidcConfig(ctx: Ctx): Promise<OidcClientConfig | null> {
  const cloud = ctx.db.getSetting<{ oidc?: { issuer: string; client_id: string; client_secret?: string } | null }>('cloud');
  if (cloud?.oidc?.client_id) return { issuer: cloud.oidc.issuer.replace(/\/+$/, ''), clientId: cloud.oidc.client_id, clientSecret: cloud.oidc.client_secret, cloud: true };
  const c = ctx.config.oidc;
  if (c.clientId) return { issuer: c.issuer, clientId: c.clientId, clientSecret: c.clientSecret };
  return null;
}

export async function discover(ctx: Ctx, issuer: string): Promise<Discovery> {
  const hit = discoveryCache.get(issuer);
  if (hit && Date.now() - hit.at < 3600_000) return hit.d;
  const r = await ctx.fetch(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new OidcError(`Fant ikke OIDC-oppsettet hos ${issuer} (${r.status})`);
  const d = (await r.json()) as Discovery;
  if (d.issuer.replace(/\/+$/, '') !== issuer) throw new OidcError('Utstederen i discovery stemmer ikke');
  discoveryCache.set(issuer, { at: Date.now(), d });
  return d;
}

/**
 * Universell passkey: Skjold Cloud starter passkeyen med en gang når appen sender login_hint=passkey. Bare til
 * Skjold Cloud (koblet server, eller en utsteder med skjold.godkjenn) – andre OIDC-utstedere ville lest det som et brukernavn.
 */
export const kanPasskey = (cfg: Pick<OidcClientConfig, 'cloud'>, d: Pick<Discovery, 'scopes_supported'> | null | undefined) =>
  Boolean(cfg.cloud || d?.scopes_supported?.includes(GODKJENN_SCOPE));

export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/**
 * Lager innloggingsadressen og husker state, code_verifier og nonce til callbacken.
 * Med `linkUserId` kobler callbacken Skjold-kontoen til den brukeren («Koble til Skjold-konto»).
 */
export async function startLogin(ctx: Ctx, redirectUri: string, returnTo?: string, linkUserId?: string, passkey = false, stille = false, bind?: string, metode?: string): Promise<string> {
  const cfg = await oidcConfig(ctx);
  if (!cfg) throw new OidcError('Innlogging med Skjold er ikke satt opp');
  const d = await discover(ctx, cfg.issuer);
  const state = randomKey(24);
  const verifier = randomKey(48);
  const nonce = randomKey(24);
  ctx.db.run('DELETE FROM oidc_states WHERE created_at < ?', Date.now() - 15 * 60_000);
  ctx.db.run('INSERT INTO oidc_states (state, code_verifier, nonce, redirect_uri, return_to, link_user_id, bind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    state, verifier, nonce, redirectUri, returnTo ?? null, linkUserId ?? null, bind ? sha256Hex(bind) : null, Date.now());
  const u = new URL(d.authorization_endpoint);
  u.search = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    scope: oidcScope(d),
    state,
    nonce,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: 'S256',
    ...(passkey && kanPasskey(cfg, d) ? { login_hint: 'passkey' } : {}),
    ...(!linkUserId && !stille && metode && ['qr', 'passord', 'reset'].includes(metode) && kanPasskey(cfg, d) ? { login_hint: metode } : {}),
    // Stille innlogging fra «Mine tjenester» i Skjold Cloud: ingen side, bare en kode eller en feil.
    ...(stille ? { prompt: 'none' } : {}),
  }).toString();
  return u.toString();
}

const sha256Hex = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Stemmer informasjonskapselen med den innloggingen ble startet med? Innlogginger uten binding (tilbakeadressen var på
 * en annen adresse enn nettleseren, så kapselen ikke kan følge med) godtas som før.
 */
export function bindingStemmer(lagret: string | null | undefined, kapsel: string | undefined): boolean {
  if (!lagret) return true;
  if (!kapsel) return false;
  const a = Buffer.from(sha256Hex(kapsel));
  const b = Buffer.from(lagret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Henter og sletter lagret state (kan brukes én gang). */
export function takeState(ctx: Ctx, state: string) {
  const row = ctx.db.get<{ code_verifier: string; nonce: string; redirect_uri: string; return_to: string | null; link_user_id: string | null; bind: string | null }>(
    'SELECT code_verifier, nonce, redirect_uri, return_to, link_user_id, bind FROM oidc_states WHERE state = ? AND created_at > ?', state, Date.now() - 15 * 60_000,
  );
  ctx.db.run('DELETE FROM oidc_states WHERE state = ?', state);
  return row;
}

/** Bytter koden mot tokens, sjekker id_token og gir identiteten. `nonce` er null for app-flyten. */
export async function exchangeCode(ctx: Ctx, code: string, verifier: string, redirectUri: string, nonce: string | null): Promise<OidcIdentity> {
  const cfg = await oidcConfig(ctx);
  if (!cfg) throw new OidcError('Innlogging med Skjold er ikke satt opp');
  const d = await discover(ctx, cfg.issuer);
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, client_id: cfg.clientId });
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
  if (cfg.clientSecret) headers.authorization = `Basic ${Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`).toString('base64')}`;
  const r = await ctx.fetch(d.token_endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
  const tok = (await r.json().catch(() => ({}))) as SkjoldTokens & { id_token?: string; error?: string };
  if (!r.ok || !tok.id_token) throw new OidcError(`Skjold godtok ikke innloggingen (${tok.error ?? r.status})`);
  const claims = await verifyIdToken(ctx, tok.id_token, d, cfg.clientId);
  if (nonce !== null && claims.nonce !== nonce) throw new OidcError('Feil nonce i id_token');
  const id: OidcIdentity = { sub: String(claims.sub), email: claims.email, email_verified: claims.email_verified, name: claims.name, picture: claims.picture };
  if (typeof claims.sid === 'string' && claims.sid) id.sid = claims.sid.slice(0, 200);
  if (claims.barn === true) id.barn = true;
  if (typeof claims.skjold_rolle === 'string') id.skjold_rolle = claims.skjold_rolle;
  // id_token har ikke alltid e-post og navn; userinfo har det.
  if (tok.access_token && d.userinfo_endpoint && (!id.email || !id.name)) {
    const u = await ctx.fetch(d.userinfo_endpoint, { headers: { authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(10_000) });
    if (u.ok) {
      const info = (await u.json()) as OidcIdentity;
      if (info.sub === id.sub) Object.assign(id, { email: id.email ?? info.email, email_verified: id.email_verified ?? info.email_verified, name: id.name ?? info.name, picture: id.picture ?? info.picture });
    }
  }
  id.picture = absolutePicture(id.picture, cfg.issuer);
  Object.defineProperty(id, 'tokens', { value: { access_token: tok.access_token, refresh_token: tok.refresh_token, expires_in: tok.expires_in, scope: tok.scope }, enumerable: false });
  return id;
}

/** Profilbildet fra Skjold som hel adresse. En sti (/oauth/bilde/<sub>?v=…) gjelder hos utstederen. */
export function absolutePicture(picture: string | null | undefined, issuer: string): string | undefined {
  if (!picture) return undefined;
  if (/^https?:\/\//i.test(picture)) return picture;
  return picture.startsWith('/') ? `${issuer.replace(/\/+$/, '')}${picture}` : undefined;
}

async function jwks(ctx: Ctx, uri: string, force = false): Promise<JsonWebKey[]> {
  const hit = jwksCache.get(uri);
  if (!force && hit && Date.now() - hit.at < 3600_000) return hit.keys;
  const r = await ctx.fetch(uri, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new OidcError('Fant ikke nøklene til utstederen');
  const keys = ((await r.json()) as { keys: JsonWebKey[] }).keys ?? [];
  jwksCache.set(uri, { at: Date.now(), keys });
  return keys;
}

const ALGS: Record<string, { hash: string; ec?: boolean }> = {
  ES256: { hash: 'sha256', ec: true },
  ES384: { hash: 'sha384', ec: true },
  RS256: { hash: 'sha256' },
  RS384: { hash: 'sha384' },
  RS512: { hash: 'sha512' },
};

export async function verifyIdToken(ctx: Ctx, idToken: string, d: Discovery, clientId: string): Promise<Record<string, any>> {
  const [h, p, s] = idToken.split('.');
  if (!h || !p || !s) throw new OidcError('Ugyldig id_token');
  const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg: string; kid?: string };
  const alg = ALGS[header.alg];
  if (!alg) throw new OidcError(`id_token har en algoritme vi ikke godtar (${header.alg})`);
  const pick = (keys: JsonWebKey[]) => keys.find((k) => (!header.kid || k.kid === header.kid) && (!k.use || k.use === 'sig'));
  let key = pick(await jwks(ctx, d.jwks_uri));
  if (!key) key = pick(await jwks(ctx, d.jwks_uri, true));
  if (!key) throw new OidcError('Fant ikke nøkkelen som signerte id_token');
  const pub = createPublicKey({ key, format: 'jwk' });
  const ok = cryptoVerify(alg.hash, Buffer.from(`${h}.${p}`), alg.ec ? { key: pub, dsaEncoding: 'ieee-p1363' } : pub, Buffer.from(s, 'base64url'));
  if (!ok) throw new OidcError('Signaturen på id_token stemmer ikke');
  const c = JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, any>;
  const now = Math.floor(Date.now() / 1000);
  if (String(c.iss).replace(/\/+$/, '') !== d.issuer.replace(/\/+$/, '')) throw new OidcError('Feil utsteder i id_token');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) throw new OidcError('id_token er ikke laget for denne serveren');
  if (typeof c.exp !== 'number' || c.exp < now - 60) throw new OidcError('id_token er utløpt');
  if (!c.sub) throw new OidcError('id_token mangler sub');
  return c;
}
