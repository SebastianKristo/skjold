// Skjold-kontoen per bruker: en innlogget Skjoldlab-bruker kobler kontoen sin til Skjold-kontoen sin (Skjold Cloud), som i Skjold Drive og
// Skjold Bilder. Da vet Skjoldlab hvilken Skjold-konto (`sub`) hver bruker har. Skjold Glimt bruker det til å finne igjen brukeren
// (server/glimt/tjeneste/).
//
// VALG (docs/sikkerhet.md, docs/skjold-cloud.md): selve koblingen gir aldri en økt. Den bestemmer hvilken Skjold-konto som kan bruke
// «Logg inn med Skjold» for brukeren (server/auth/skjold-innlogging.js, med Skjoldlab-tofaktor fra internett).
//   - Flyten krever at brukeren allerede er innlogget i Skjoldlab med økt (passord og 2FA etter de vanlige reglene), ikke app-token og
//     ikke under «Logg inn som».
//   - Callback-en godtas bare i samme økt som startet koblingen (state er bundet til bruker og økt, PKCE S256, 10 minutter).
//   - Den lager aldri en økt og setter aldri pålitelig enhet. Uten økt gir callback-en bare en feilside.
//   - Én Skjold-konto kan bare kobles til én Skjoldlab-bruker.
//
// OIDC-klienten kommer fra koblingen av serveren (kobling.js: redirect_uris ved kobling, klienthemmeligheten kryptert). Mangler den
// (serveren ble koblet før dette fantes), sier status `klar: false` og hva admin må gjøre (koble fra og til igjen).
//
// Ruter (/api/me/skjold-konto, økt):
//   GET    /            → {klar, grunn?, koblet, konto:{email, name, kobletAt}|null}
//   GET    /start       → 302 til Skjold Cloud (/oauth/authorize, scope «openid profile email», PKCE)
//   GET    /callback    → tilbake fra Skjold Cloud: lagrer koblingen og sender brukeren til Innstillinger → Konto og sikkerhet
//   DELETE /            → {ok}: glemmer koblingen (og Skjold Glimt-koblingene som bygde på den slutter å virke)
import { Hono } from 'hono';
import { createHash, randomBytes } from 'node:crypto';
import { db, q } from '../db.js';
import { sessionUser, currentSessionId } from '../auth/session.js';
import { originOf46 } from '../auth/server-address.js';
import { oidcKlient, registrerteKontoRedirects, hentFraCloud, KONTO_CALLBACK, status as cloudStatus } from './kobling.js';

db.exec(`CREATE TABLE IF NOT EXISTS skjold_konto (user_id TEXT PRIMARY KEY, sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', linked_at INTEGER NOT NULL);`);

const NS = { 'Cache-Control': 'no-store' };
const FLYT_MS = 10 * 60_000;
const flyter = new Map(); // state → {user, sid, verifier, redirect, at}
const b64u = (b) => Buffer.from(b).toString('base64url');
const trim = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const INNSTILLINGER_LENKE = '/#/innstillinger/konto';

/** Koblingen for brukeren, eller null. */
export function skjoldKontoFor(user) {
  const r = q('SELECT * FROM skjold_konto WHERE user_id=?').get(String(user ?? ''));
  return r ? { sub: r.sub, email: r.email, name: r.name, kobletAt: new Date(r.linked_at).toISOString() } : null;
}
/** Brukeren som har koblet Skjold-kontoen `sub`, eller null. */
export const brukerForSub = (sub) => (sub ? q('SELECT user_id FROM skjold_konto WHERE sub=?').pluck().get(String(sub)) ?? null : null);
/** Lagrer koblingen. → {ok} | {error, status} (kontoen er koblet til en annen bruker) */
export function lagreSkjoldKonto(user, { sub, email = '', name = '' }, now = Date.now()) {
  const s = String(sub ?? '').trim();
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(s)) return { error: 'Skjold Cloud ga ingen gyldig konto-id', status: 502 };
  const annen = brukerForSub(s);
  if (annen && annen !== user) return { error: 'Denne Skjold-kontoen er allerede koblet til en annen bruker i Skjoldlab.', status: 409 };
  q(`INSERT INTO skjold_konto(user_id, sub, email, name, linked_at) VALUES(?,?,?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET sub=excluded.sub, email=excluded.email, name=excluded.name, linked_at=excluded.linked_at`).run(user, s, String(email).slice(0, 200), String(name).slice(0, 120), now);
  return { ok: true };
}
export const fjernSkjoldKonto = (user) => q('DELETE FROM skjold_konto WHERE user_id=?').run(user).changes > 0;

/** Kan brukerne koble Skjold-kontoen nå? → {klar, grunn?} */
async function klarhet() {
  if (oidcKlient()) return { klar: true };
  let koblet = false;
  try { koblet = (await cloudStatus()).koblet; } catch { /* */ }
  return { klar: false, grunn: koblet
    ? 'Skjoldlab ble koblet til Skjold Cloud før kobling av Skjold-kontoer fantes. Admin må koble Skjoldlab fra og til Skjold Cloud igjen (Konto og sikkerhet → Skjold Cloud).'
    : 'Skjoldlab er ikke koblet til Skjold Cloud. Admin kobler den til under Konto og sikkerhet → Skjold Cloud.' };
}

let disco = { at: 0, iss: '', d: null };
/** Endepunktene til Skjold Cloud (oppdagelse, hurtigbufret en time). Brukes også av «Logg inn med Skjold». */
export async function endepunkter(iss) {
  if (disco.d && disco.iss === iss && Date.now() - disco.at < 3600_000) return disco.d;
  let d = { authorization_endpoint: `${iss}/oauth/authorize`, token_endpoint: `${iss}/oauth/token`, userinfo_endpoint: `${iss}/oauth/userinfo`, jwks_uri: `${iss}/.well-known/jwks.json` };
  try {
    const r = await hentFraCloud(`${iss}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) });
    if (r.ok) { const j = await r.json(); if (j?.authorization_endpoint && j?.token_endpoint) d = { ...d, ...j }; }
  } catch { /* standardstiene */ }
  disco = { at: Date.now(), iss, d };
  return d;
}
/** Tester: glem flytene og oppdagelsen. */
export const _nullstillKonto = () => { flyter.clear(); disco = { at: 0, iss: '', d: null }; };

function side(c, status, tittel, tekst) {
  return c.html(`<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(tittel)} · Skjoldlab</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#ece8df;font:16px system-ui,-apple-system,sans-serif">
<main style="max-width:440px;padding:28px;text-align:center"><h1 style="font-size:22px">${esc(tittel)}</h1><p style="color:#a5a19a;line-height:1.55">${esc(tekst)}</p>
<p><a href="${INNSTILLINGER_LENKE}" style="color:#f0c46a">Til Konto og sikkerhet</a></p></main>`, status, NS);
}

export const skjoldKontoApi = new Hono();
// Bare med økt (ikke app-token), og ikke under «Logg inn som»: koblingen er brukerens eget valg.
skjoldKontoApi.use('*', async (c, next) => {
  const u = c.get('impersonation')?.target ? null : sessionUser(c);
  if (!u) {
    if (c.req.path.endsWith('/callback')) return side(c, 401, 'Logg inn først', 'Skjold-kontoen kobles bare mens du er innlogget i Skjoldlab. Logg inn og prøv igjen fra Konto og sikkerhet.');
    return c.json({ error: c.get('impersonation')?.target ? 'Skjold-kontoen kan ikke kobles under «Logg inn som»' : 'Ikke innlogget' }, c.get('impersonation')?.target ? 403 : 401, NS);
  }
  c.set('user', u);
  await next();
});

skjoldKontoApi.get('/', async (c) => {
  const u = c.get('user'), k = skjoldKontoFor(u), kl = await klarhet();
  return c.json({ ...kl, koblet: !!k, konto: k ? { email: k.email, name: k.name, kobletAt: k.kobletAt } : null }, 200, NS);
});

skjoldKontoApi.get('/start', async (c) => {
  const u = c.get('user');
  const o = oidcKlient();
  if (!o) return side(c, 409, 'Ikke klar ennå', (await klarhet()).grunn);
  const sid = currentSessionId(c);
  if (!sid) return side(c, 401, 'Logg inn først', 'Skjold-kontoen kobles bare med en vanlig innlogging i nettleseren.');
  // Tilbake-adressen må være den brukeren er på nå (ellers følger ikke økten med), og den må være registrert i Skjold Cloud.
  // Først adressen slik nettleseren brukte den (også en lokal IP), så den Skjoldlab ellers ville valgt. Begge sjekkes mot listen som er
  // registrert i Skjold Cloud, så en falsk Host-header kan ikke sende koden et annet sted.
  const lov = await registrerteKontoRedirects();
  let raa = '';
  try { const u = new URL(c.req.url); raa = `${u.protocol}//${c.req.header('host') || u.host}`; } catch { /* */ }
  const redirect = [raa, originOf46(c, { preferPublic: false })].map((o) => `${trim(o)}${KONTO_CALLBACK}`).find((r) => lov.includes(r));
  if (!redirect) {
    const andre = lov.map((x) => x.replace(KONTO_CALLBACK, '')).join(' eller ');
    return side(c, 400, 'Åpne Skjoldlab på en kjent adresse', `Skjold Cloud sender deg bare tilbake til adressene Skjoldlab har meldt${andre ? ` (${andre})` : ''}. Åpne Skjoldlab der og prøv igjen.`);
  }
  for (const [st, f] of flyter) if (Date.now() - f.at > FLYT_MS) flyter.delete(st);
  const state = b64u(randomBytes(18)), verifier = b64u(randomBytes(32));
  flyter.set(state, { user: u, sid, verifier, redirect, at: Date.now() });
  const d = await endepunkter(o.issuer);
  const qs = new URLSearchParams({ response_type: 'code', client_id: o.clientId, redirect_uri: redirect, scope: 'openid profile email', state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
  return c.redirect(`${d.authorization_endpoint}?${qs}`, 302);
});

skjoldKontoApi.get('/callback', async (c) => {
  const u = c.get('user');
  const state = c.req.query('state') ?? '', f = flyter.get(state);
  flyter.delete(state);
  if (!f || Date.now() - f.at > FLYT_MS) return side(c, 400, 'Koblingen gikk ut', 'Start koblingen på nytt fra Konto og sikkerhet.');
  // Samme bruker og samme økt som startet koblingen. En lenke fra noen andre kan ikke koble deres konto til din bruker.
  if (f.user !== u || f.sid !== currentSessionId(c)) return side(c, 403, 'Feil økt', 'Koblingen ble startet i en annen innlogging. Start den på nytt fra Konto og sikkerhet.');
  if (c.req.query('error')) return side(c, 403, 'Avbrutt', 'Skjold Cloud ga ikke tilgang. Ingenting er endret.');
  const o = oidcKlient();
  if (!o) return side(c, 409, 'Ikke klar', (await klarhet()).grunn);
  let info;
  try {
    const d = await endepunkter(o.issuer);
    const tr = await hentFraCloud(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ grant_type: 'authorization_code', code: c.req.query('code') ?? '', redirect_uri: f.redirect, client_id: o.clientId, client_secret: o.hemmelighet, code_verifier: f.verifier }).toString() });
    const tok = await tr.json().catch(() => ({}));
    if (!tr.ok || !tok?.access_token) throw new Error(`token ${tok?.error ?? tr.status}`);
    const ur = await hentFraCloud(d.userinfo_endpoint, { headers: { authorization: `Bearer ${tok.access_token}`, accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    info = await ur.json().catch(() => ({}));
    if (!ur.ok || !info?.sub) throw new Error(`userinfo ${ur.status}`);
  } catch (e) {
    console.warn(`[skjold-konto] koblingen feilet: ${String(e?.message ?? e).slice(0, 120)}`); // aldri koder, tokens eller hemmeligheter
    return side(c, 502, 'Koblingen feilet', 'Fikk ikke svar fra Skjold Cloud. Prøv igjen.');
  }
  const r = lagreSkjoldKonto(u, { sub: info.sub, email: info.email ?? '', name: info.name ?? '' });
  if (r.error) return side(c, r.status, 'Ikke koblet', r.error);
  console.info('[skjold-konto] en bruker koblet Skjold-kontoen sin');
  // Google Kalender fra Skjold-kontoen kobles av seg selv når Skjold Cloud gir tilgang (dynamisk import: birthdays.js importerer denne fila)
  import('../kalender/birthdays.js').then((m) => m.googleKontoAuto(u, { tving: true })).catch(() => {});
  return c.redirect(INNSTILLINGER_LENKE, 302);
});

skjoldKontoApi.delete('/', (c) => {
  fjernSkjoldKonto(c.get('user'));
  return c.json({ ok: true }, 200, NS);
});
