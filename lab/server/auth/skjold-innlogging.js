// «Logg inn med Skjold»: Skjold-kontoen (Skjold Cloud, OIDC) erstatter passordet. Valget til eieren (docs/sikkerhet.md, docs/skjold-cloud.md):
//
//   - Bare en Skjold-konto som allerede er koblet til en Skjoldlab-bruker (server/cloud/konto.js, `sub` per bruker) kan logge inn.
//     En ukjent konto avvises med en forklaring om å koble den under Innstillinger.
//   - Selvstendige apper over HTTPS krever signert bekreftelse fra Cloud.
//   - Lab-appen på iOS og Android krever signert bekreftelse fra Cloud både hjemme og ute. Ingen ekstra Lab-kode.
//   - I Lab på web fra internett kreves alltid Skjoldlab-tofaktor i tillegg (samme 2FA-steg som passordinnloggingen: billett 5 min, 5 forsøk).
//     Har brukeren ikke tofaktor, avvises innloggingen fra internett med en forklaring.
//   - Hjemme (lokal klientadresse fra tilkoblingen eller CF-Connecting-IP, aldri X-Forwarded-For) gjelder reglene fra passordinnloggingen:
//     tofaktor når det er på. En pålitelig enhet (gyldig enhetscookie for samme bruker, ikke låst, lokal adresse) hopper over tofaktor,
//     slik den i dag hopper over hele innloggingen.
//   - Ny enhet fra internett må fortsatt godkjennes (security.js gate51) når 2FA-steget fullføres i /api/auth/totp.
//
// OIDC: Authorization Code + PKCE (S256), state og nonce, med OIDC-klienten fra koblingen (kobling.js oidcKlient). Flyten er bundet til
// nettleseren med en tilfeldig nøkkel i en httpOnly-cookie (hl_sk), så en lenke fra noen andre ikke kan logge deg inn på deres konto
// (innloggings-CSRF). state er engangs og gjelder i 10 minutter. id_token valideres: ES256-signatur mot Skjold Clouds nøkler (JWKS),
// iss, aud, exp og nonce. `sub` hentes bare fra et gyldig id_token.
//
// Ruter (uten innlogging):
//   GET /api/auth/skjold/start[?next=/sti]                                   → 302 til Skjold Cloud (web)
//   GET /api/auth/skjold/start?client=kalender|skjoldlab|huske&redirect=…&state=…&cc=…  → samme, for appene (systemets nettleser)
//   GET /api/auth/skjold/callback?code&state                                 → web: økt (eller 2FA-steget på /login?skjold=1)
//                                                                             → app: redirect?code=…&state=… (eller 2FA-steget først)
//   GET /api/auth/skjold/status                                              → {steg:'tofaktor', navn} | {feil} | {} (innloggingssiden)
//   GET /api/auth/skjold/app                                                 → etter 2FA i nettleseren: redirect?code=…&state=… til appen
// Appene bytter koden mot et token med POST /api/auth/token (app-login.js), som «Logg inn med Skjoldlab-appen» og QR-flyten.
// Klienthemmeligheten, koder og tokens logges aldri og sendes aldri til nettleseren.
import { Hono } from 'hono';
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { db } from '../db.js';
import { createSession, rememberDevice, destroySession, forgetDevice, currentDeviceId, currentSessionId, sessionUser, userInfo, cookieSecure, trustIp, isLan, trustedDeviceFor,
  createTicket, clientIp, loginBlocked, loginFailed, loginSucceeded } from './session.js';
import { gate51, afterLogin51 } from './security.js';
import { skjoldAppKode, skjoldAppForesporsel } from './app-login.js';
import { velgReturadresse, oidcKlient, registrerteInnloggingRedirects, hentFraCloud, INNLOGGING_CALLBACK } from '../cloud/kobling.js';
import { brukerForSub, endepunkter, skjoldKontoFor } from '../cloud/konto.js';

const NS = { 'Cache-Control': 'no-store' };
const FLYT_MS = 10 * 60_000;
const COOKIE = 'hl_sk', STI = '/api/auth/skjold';
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = (v) => createHash('sha256').update(String(v)).digest('hex');
const trim = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const likt = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

/** Feiltekstene brukerne ser (web via /status, appene som error_description). */
export const FEIL = {
  ukjent: 'Denne Skjold-kontoen er ikke koblet til en bruker her. Logg inn med passord og koble den under Innstillinger.',
  cloudBekreftelse: 'Skjold Cloud må bekrefte innloggingen. Prøv igjen med passkey eller QR-kode.',
  tofaktor: 'Fra internett krever «Logg inn med Skjold» at tofaktor er på for brukeren. Logg inn hjemme, eller logg inn med passord og slå på tofaktor under Innstillinger → Konto og sikkerhet.',
  avbrutt: 'Innloggingen ble avbrutt i Skjold Cloud. Ingenting er endret.',
  utlopt: 'Innloggingen tok for lang tid. Prøv igjen.',
  feil: 'Fikk ikke bekreftet Skjold-kontoen. Prøv igjen.',
  ikkeKlar: 'Logg inn med Skjold er ikke klart på denne serveren. Admin kobler Skjoldlab til Skjold Cloud under Konto og sikkerhet → Skjold Cloud.',
  adresse: 'Skjold Cloud sender deg bare tilbake til adressene Skjoldlab har meldt. Åpne Skjoldlab på den vanlige adressen og prøv igjen.',
  sperret: 'For mange forsøk. Prøv igjen om litt.',
};

// state → {nokkel (sha av cookie-verdien), verifier, nonce, redirect, app, next, at}. Engangs.
const flyter = new Map();
// sha(cookie) → {user, app, next, feil, tofaktor, at}: det som skjer etter callback-en (2FA-steget og appens kode).
const etter = new Map();
function rydd(now = Date.now()) {
  for (const [k, f] of flyter) if (now - f.at > FLYT_MS) flyter.delete(k);
  for (const [k, f] of etter) if (now - f.at > FLYT_MS) etter.delete(k);
}
/** Tester: glem flytene og nøklene. */
export const _nullstillSkjoldInnlogging = () => { flyter.clear(); etter.clear(); jwks = { at: 0, uri: '', keys: [] }; };
/** Tester: flytene som venter. */
export const _skjoldInnlogging = { flyter, etter };

/* ---------------- id_token ---------------- */

let jwks = { at: 0, uri: '', keys: [] };
async function nokler(uri, { tving = false } = {}) {
  if (!tving && jwks.uri === uri && Date.now() - jwks.at < 3600_000 && jwks.keys.length) return jwks.keys;
  const r = await hentFraCloud(uri, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  const j = r.ok ? await r.json().catch(() => ({})) : {};
  jwks = { at: Date.now(), uri, keys: Array.isArray(j?.keys) ? j.keys : [] };
  return jwks.keys;
}
const jsonDel = (s) => JSON.parse(Buffer.from(String(s), 'base64url').toString('utf8'));
/** Adressen til nøklene (jwks_uri): bare på samme vert som utstederen, ellers standardstien. */
function jwksUri(iss, d) {
  const std = `${iss}/.well-known/jwks.json`;
  try { const u = new URL(d?.jwks_uri ?? std), i = new URL(iss); return u.origin === i.origin ? u.toString() : std; } catch { return std; }
}
/**
 * Validerer id_token fra Skjold Cloud: ES256 med en nøkkel fra JWKS (kid), iss = utstederen, aud = klient-id, exp i framtiden (1 min slakk),
 * iat ikke i framtiden, og nonce = den vi sendte. → claims | kaster Error (meldingen logges, aldri tokenet)
 */
export async function validerIdToken(token, { issuer, clientId, nonce, jwksUri: uri, now = Date.now() }) {
  const deler = String(token ?? '').split('.');
  if (deler.length !== 3) throw new Error('id_token mangler');
  let hode, claims;
  try { hode = jsonDel(deler[0]); claims = jsonDel(deler[1]); } catch { throw new Error('id_token kan ikke leses'); }
  if (hode?.alg !== 'ES256') throw new Error('id_token har feil algoritme');
  let keys = await nokler(uri);
  if (!keys.some((k) => k.kid === hode.kid)) keys = await nokler(uri, { tving: true });
  const jwk = keys.find((k) => k.kid === hode.kid && k.kty === 'EC' && k.crv === 'P-256');
  if (!jwk) throw new Error('ukjent nøkkel for id_token');
  const ok = verify('sha256', Buffer.from(`${deler[0]}.${deler[1]}`), { key: createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' },
    Buffer.from(deler[2], 'base64url'));
  if (!ok) throw new Error('id_token har ugyldig signatur');
  const sek = Math.floor(now / 1000);
  if (trim(claims.iss) !== trim(issuer)) throw new Error('id_token har feil utsteder');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(clientId) || (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId)) throw new Error('id_token er til en annen klient');
  if (!(Number(claims.exp) > sek - 60)) throw new Error('id_token er utløpt');
  if (Number(claims.iat) > sek + 120) throw new Error('id_token er fra framtiden');
  if (!nonce || typeof claims.nonce !== 'string' || !likt(claims.nonce, nonce)) throw new Error('id_token har feil nonce');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('id_token mangler sub');
  return claims;
}

/* ---------------- Hjelpere ---------------- */

/** Bare stier på Skjoldlab selv (ingen åpen videresending). */
const tryggNeste = (n) => (typeof n === 'string' && /^\/(?![/\\])[^\s]*$/.test(n) && n.length < 500 ? n : '');

function side(c, status, tittel, tekst) {
  return c.html(`<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(tittel)} · ${process.env.SKJOLD_APP ? 'Skjold Cloud' : 'Skjoldlab'}</title>
<link rel="stylesheet" href="/assets/css/tokens.css"><link rel="stylesheet" href="/assets/css/pages/login.css">
<body class="sk-side"><main class="sk-side-kort"><h1>${esc(tittel)}</h1><p>${esc(tekst)}</p><p><a href="/login">Til innloggingen</a></p></main>`, status, NS);
}
/** Tilbake til appen med en feil (bare med appens egen state, så ingen andre kan lage meldingen). */
const tilAppFeil = (c, app, kode) => c.redirect(`${app.redirect}?${new URLSearchParams({ error: kode === 'avbrutt' ? 'access_denied' : 'skjold_login_failed', error_description: FEIL[kode] ?? FEIL.feil, state: app.state })}`, 302);
/** Avslutt med en feil: appen får den i retur-adressen, web får den på innloggingssiden (/status). */
function avslutt(c, nokkel, f, kode) {
  if (f?.app) { etter.delete(nokkel); return tilAppFeil(c, f.app, kode); }
  etter.set(nokkel, { feil: FEIL[kode] ?? FEIL.feil, at: Date.now() });
  if (process.env.SKJOLD_APP) return side(c,403,'Kunne ikke logge inn',FEIL[kode] ?? FEIL.feil);
  return c.redirect('/login?skjold=1', 302);
}

/* ---------------- Rutene ---------------- */

export const skjoldInnloggingApi = new Hono();

// Slå opp egen kobling på nytt slik at eksisterende økter også får oppdatert bilde.
// Verken kontoidentifikator, utsteder eller bildeadresse kommer fra forespørselen.
skjoldInnloggingApi.get('/profilbilde', async c => {
  const user = sessionUser(c);
  if (!user) return c.body(null,401,NS);
  return cloudProfilbilde(c, user);
});

export async function cloudProfilbilde(c, user) {
  const sub = skjoldKontoFor(user)?.sub;
  if (!sub || !/^[A-Za-z0-9_-]{6,128}$/.test(sub)) return c.body(null,404,NS);
  const issuer = oidcKlient()?.issuer;
  if (!issuer?.startsWith('https://')) return c.body(null,404,NS);
  try {
    const r = await hentFraCloud(new URL('/oauth/bilde/'+sub,issuer).href, {
      redirect:'error', signal:AbortSignal.timeout(5000)
    });
    const type = r.headers.get('content-type')?.split(';')[0];
    if (!r.ok || !['image/jpeg','image/png','image/webp'].includes(type)) {
      await r.body?.cancel();
      return c.body(null,404,NS);
    }
    return c.body(r.body,200,{...NS,'Content-Type':type,'X-Content-Type-Options':'nosniff'});
  } catch { return c.body(null,502,NS); }
}

skjoldInnloggingApi.get('/konto', (c) => {
  const issuer = oidcKlient()?.issuer;
  if (!issuer?.startsWith('https://')) return side(c, 503, 'Skjold Cloud', 'Serveren mangler en sikker Cloud-tilkobling.');
  return c.redirect(new URL('/konto/', issuer).href, 302);
});

skjoldInnloggingApi.get('/start', async (c) => {
  const q = c.req.query();
  const app = q.client ? skjoldAppForesporsel(q) : null;
  if (app?.error) return side(c, 400, 'Kan ikke logge inn', app.error);
  const o = oidcKlient();
  if (!o) return app ? tilAppFeil(c, app, 'ikkeKlar') : side(c, 409, 'Ikke klart', FEIL.ikkeKlar);
  if (loginBlocked(clientIp(c))) return app ? tilAppFeil(c, app, 'sperret') : side(c, 429, 'Vent litt', FEIL.sperret);
  const lov = await registrerteInnloggingRedirects();
  const redirect = velgReturadresse(c, lov, INNLOGGING_CALLBACK);
  if (!redirect) return app ? tilAppFeil(c, app, 'adresse') : side(c, 400, 'Åpne Skjoldlab på en kjent adresse', FEIL.adresse);
  rydd();
  const nokkel = b64u(randomBytes(24)), state = b64u(randomBytes(18)), verifier = b64u(randomBytes(32)), nonce = b64u(randomBytes(18));
  flyter.set(state, { nokkel: sha(nokkel), verifier, nonce, redirect, app, next: tryggNeste(q.next), at: Date.now() });
  setCookie(c, COOKIE, nokkel, { httpOnly: true, secure: cookieSecure(c), sameSite: 'Lax', path: STI, maxAge: FLYT_MS / 1000 });
  const d = await endepunkter(o.issuer);
  const qs = new URLSearchParams({ response_type: 'code', client_id: o.clientId, redirect_uri: redirect, scope: 'openid profile email', state, nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
  if (app?.client === 'skjoldlab' || (process.env.SKJOLD_APP && redirect.startsWith('https://'))) qs.set('acr_values','urn:skjold:bekreftet');
  if (['passkey','qr','passord','reset'].includes(q.metode)) qs.set('login_hint', q.metode);
  return c.redirect(`${d.authorization_endpoint}?${qs}`, 302);
});

skjoldInnloggingApi.get('/callback', async (c) => {
  const ip = clientIp(c);
  const state = c.req.query('state') ?? '', f = flyter.get(state);
  flyter.delete(state); // engangs, også når noe under feiler
  const raaNokkel = getCookie(c, COOKIE) ?? '';
  if (!f || Date.now() - f.at > FLYT_MS) { loginFailed(ip); return side(c, 400, 'Innloggingen gikk ut', FEIL.utlopt); }
  // Samme nettleser som startet innloggingen.
  if (!raaNokkel || !likt(sha(raaNokkel), f.nokkel)) { loginFailed(ip); return side(c, 403, 'Feil nettleser', 'Innloggingen ble startet i en annen nettleser. Start den på nytt.'); }
  const nokkel = f.nokkel;
  etter.set(nokkel, { app: f.app, next: f.next, at: Date.now() });
  const ef = etter.get(nokkel);
  if (loginBlocked(ip)) return avslutt(c, nokkel, ef, 'sperret');
  if (c.req.query('error')) return avslutt(c, nokkel, ef, 'avbrutt');
  const o = oidcKlient();
  if (!o) return avslutt(c, nokkel, ef, 'ikkeKlar');
  let claims;
  try {
    const d = await endepunkter(o.issuer);
    const tr = await hentFraCloud(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ grant_type: 'authorization_code', code: c.req.query('code') ?? '', redirect_uri: f.redirect, client_id: o.clientId, client_secret: o.hemmelighet, code_verifier: f.verifier }).toString() });
    const tok = await tr.json().catch(() => ({}));
    if (!tr.ok || !tok?.id_token) throw new Error(`token ${tok?.error ?? tr.status}`);
    claims = await validerIdToken(tok.id_token, { issuer: o.issuer, clientId: o.clientId, nonce: f.nonce, jwksUri: jwksUri(o.issuer, d) });
  } catch (e) {
    loginFailed(ip);
    console.warn(`[skjold-innlogging] avvist: ${String(e?.message ?? e).slice(0, 120)}`); // aldri koder, tokens eller hemmeligheter
    return avslutt(c, nokkel, ef, 'feil');
  }
  const user = brukerForSub(claims.sub);
  if (!user || !userInfo(user)) {
    loginFailed(ip);
    console.info('[skjold-innlogging] en Skjold-konto som ikke er koblet til en bruker prøvde å logge inn');
    return avslutt(c, nokkel, ef, 'ukjent');
  }
  const labApp = ef.app?.client === 'skjoldlab';
  if (labApp && claims.acr !== 'urn:skjold:bekreftet') {
    loginFailed(ip);
    return avslutt(c, nokkel, ef, 'cloudBekreftelse');
  }
  const lokal = isLan(trustIp(c) || '');
  const tofaktorPa = !!userInfo(user).totp;
  const paalitelig = lokal && trustedDeviceFor(c, user);
  const ekstern = process.env.SKJOLD_APP && f.redirect.startsWith('https://');
  const bekreftet = (labApp || ekstern) && claims.acr === 'urn:skjold:bekreftet';
  if ((ekstern && !bekreftet) || (!lokal && !tofaktorPa && !bekreftet)) { loginFailed(ip); return avslutt(c, nokkel, ef, 'tofaktor'); }
  loginSucceeded(ip);
  if (!labApp && tofaktorPa && !paalitelig) {
    // Samme 2FA-steg som passordinnloggingen: billett i hl_pre (5 min, 5 forsøk), fullføres med POST /api/auth/totp på /login.
    const ticket = createTicket(user, !ef.app, { via: 'skjold' });
    setCookie(c, 'hl_pre', ticket, { httpOnly: true, secure: cookieSecure(c), sameSite: 'Strict', path: '/api/auth', maxAge: 300 });
    Object.assign(ef, { user, tofaktor: true, navn: userInfo(user).displayName ?? userInfo(user).name ?? '' });
    const neste = ef.app ? `${STI}/app` : ef.next;
    return c.redirect(`/login?skjold=1${neste ? `&next=${encodeURIComponent(neste)}` : ''}`, 302);
  }
  if (ef.app) {
    // Appen: ingen økt i nettleseren, bare en engangskode til appen.
    etter.delete(nokkel);
    deleteCookie(c, COOKIE, { path: STI });
    afterLogin51(c, user, 'skjold', { detail: { app: ef.app.client } });
    return c.redirect(skjoldAppKode(user, ef.app).redirectUrl, 302);
  }
  etter.delete(nokkel);
  deleteCookie(c, COOKIE, { path: STI });
  // En sterk, signert Cloud-bekreftelse gjelder denne økten i enkeltappen.
  // Den registrerer ikke en varig pålitelig enhet hos Lab.
  if (!bekreftet) {
    const g = gate51(c, user, { method: 'skjold', kind: 'web', remember: true });
    if (g.pending) return avslutt(c, nokkel, ef, 'feil');
    if (g.setCookie) c.header('set-cookie', g.setCookie, { append: true });
  }
  createSession(c, user);
  if (!bekreftet) rememberDevice(c, user);
  afterLogin51(c, user, 'skjold');
  return c.redirect(ef.next || '/', 302);
});

// Innloggingssiden (/login?skjold=1) spør hva som venter: tofaktor-steget eller en feil. Bare med cookien fra flyten.
skjoldInnloggingApi.get('/status', (c) => {
  const k = getCookie(c, COOKIE), ef = k ? etter.get(sha(k)) : null;
  if (!ef || Date.now() - ef.at > FLYT_MS) return c.json({}, 200, NS);
  if (ef.feil) { etter.delete(sha(k)); deleteCookie(c, COOKIE, { path: STI }); return c.json({ feil: ef.feil }, 200, NS); }
  if (ef.tofaktor) return c.json({ steg: 'tofaktor', navn: ef.navn ?? '', app: ef.app ? ef.app.client : null }, 200, NS);
  return c.json({}, 200, NS);
});

// Appen etter 2FA i nettleseren: økten fra 2FA-steget gir en engangskode til appen, og økten (og enheten) i nettleseren fjernes igjen.
skjoldInnloggingApi.get('/app', (c) => {
  const k = getCookie(c, COOKIE), ef = k ? etter.get(sha(k)) : null;
  if (!ef?.app || !ef.user || Date.now() - ef.at > FLYT_MS) return side(c, 400, 'Innloggingen gikk ut', FEIL.utlopt);
  const u = sessionUser(c);
  if (u !== ef.user) return c.redirect(`/login?skjold=1&next=${encodeURIComponent(`${STI}/app`)}`, 302);
  etter.delete(sha(k));
  deleteCookie(c, COOKIE, { path: STI });
  // Økten og enhetscookien ble laget av 2FA-steget i denne flyten (appen har sitt eget token).
  const dev = currentDeviceId(c), sid = currentSessionId(c);
  if (dev && db.prepare('SELECT created FROM devices WHERE id=?').get(dev)?.created >= ef.at) forgetDevice(c, dev);
  if (sid && db.prepare('SELECT created FROM sessions WHERE id=?').get(sid)?.created >= ef.at) destroySession(c);
  return c.redirect(skjoldAppKode(ef.user, ef.app).redirectUrl, 302);
});
