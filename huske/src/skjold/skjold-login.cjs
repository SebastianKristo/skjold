// Skjold Huske · «Logg inn med Skjold» (OpenID Connect mot Skjold Cloud, authorization code + PKCE S256).
// Samme flyt som backup/skjold-login.js, men med flere brukere: hver Skjold-konto blir sin egen bruker i Huske.
// Bare eieren og dem eieren har delt serveren med i Skjold Cloud slipper inn (medlemslisten fra Skjold Cloud).
//
//   GET  /api/auth/skjold/start?til=/     sender nettleseren til Skjold Cloud
//   GET  /api/auth/skjold/callback        tilbake fra Skjold Cloud
//
// Appene (Skjold Huske for Android, iPhone, iPad og Mac) bruker samme flyt, med ?client=huske&redirect=huske://auth&state=…&cc=…
// (PKCE S256). Da får nettleseren ingen økt: Huske sender en engangskode tilbake til appen (huske://auth?code=…&state=…), og
// appen bytter den mot et app-token med POST /api/auth/token (src/app.js). Feil går tilbake til appen som ?error=…&state=….
//
// Første bruker (ingen brukere ennå) blir administrator. Senere blir eieren i Skjold Cloud administrator, de andre
// vanlige brukere. En bruker som finnes fra før med samme Skjold-konto, logges inn som seg selv.
'use strict';
const crypto = require('crypto');
const { tredjepartStart, idTokenInnhold, skjoldClaims, STILLE_FEIL } = require('./skjold-cloud-status.cjs');
const { CALLBACK } = require('./cloud.cjs');

const b64u = b => Buffer.from(b).toString('base64url');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trim = u => String(u || '').replace(/\/+$/, '');
// Innloggingen er bundet til nettleseren som startet den (informasjonskapsel med en tilfeldig verdi), så ingen kan
// sende deg en ferdig tilbakelenke og logge deg inn som seg selv (login-CSRF).
const FLYT = 'skjold_flyt';
const flytCookie = (req) => { for (const d of String(req.headers.cookie || '').split(';')) { const [k, ...v] = d.trim().split('='); if (k === FLYT) return v.join('=') } return '' };
const likTekst = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y) };
const MAKS_FLYTER = 500;
const trygTil = t => /^\/(?![/\\])[\w\-./?=&%#~+,:@!$]*$/.test(String(t || '')) ? String(t) : '/';
const EIER = /^(owner|eier|admin)$/i;

function lagSkjoldLogin({ store, cloud, startØkt, erTunnel, log = () => {}, fetchImpl = fetch, membersTtlMs = 5 * 60000,
  appForesporsel = () => ({ error: 'Appinnlogging er ikke slått på' }), appKode = null }) {
  const flows = new Map();
  let members = { t: 0, list: [] };
  let disco = { t: 0, issuer: '', d: null };
  const klar = () => !!(cloud && cloud.connected() && cloud.oidc());

  function base(req) {
    if (erTunnel(req) && cloud.publicUrl()) return cloud.publicUrl();
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket && req.socket.encrypted ? 'https' : 'http');
    const host = String(req.headers.host || '').trim();
    return /^[\w.\-:[\]]+$/.test(host) ? `${proto === 'https' ? 'https' : 'http'}://${host}` : '';
  }

  async function endepunkter() {
    const iss = trim(cloud.oidc().issuer || cloud.issuer());
    if (disco.d && disco.issuer === iss && Date.now() - disco.t < 3600e3) return disco.d;
    let d = { authorization_endpoint: iss + '/oauth/authorize', token_endpoint: iss + '/oauth/token', userinfo_endpoint: iss + '/oauth/userinfo' };
    try {
      const r = await fetchImpl(iss + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) });
      if (r.ok) { const j = await r.json(); if (j.authorization_endpoint && j.token_endpoint) d = { ...d, ...j } }
    } catch (e) { /* standardstiene */ }
    disco = { t: Date.now(), issuer: iss, d };
    return d;
  }

  async function medlem(sub, email) {
    const e = String(email || '').toLowerCase();
    const finn = () => members.list.find(m => (m.sub && m.sub === sub) || (e && String(m.email || '').toLowerCase() === e)) || null;
    const fersk = Date.now() - members.t <= membersTtlMs;
    if (fersk && finn()) return finn();
    try { members = { t: Date.now(), list: await cloud.members() } } catch (x) { log('Fant ikke medlemslisten i Skjold Cloud: ' + x.message); return fersk ? finn() : null }
    return finn();
  }

  const bilde = p => !p ? '' : /^https?:\/\//i.test(p) ? p : p.startsWith('/') ? trim(cloud.issuer()) + p : '';

  const side = (res, kode, tittel, tekst) => {
    res.writeHead(kode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
    res.end(`<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(tittel)} · Skjold Huske</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#ece8df;font:16px system-ui,-apple-system,sans-serif">
<main style="max-width:420px;padding:28px;text-align:center"><h1 style="font-size:22px">${esc(tittel)}</h1><p style="color:#a5a19a;line-height:1.55">${tekst}</p>
<p><a href="/" style="color:#f0c46a">Til Skjold Huske</a></p></main>`);
  };

  /** Tilbake til appen med en feil (bare med appens egen state, så ingen andre kan lage meldingen). */
  const tilAppFeil = (res, app, feil, tekst) => {
    res.writeHead(302, { Location: app.redirect + '?' + new URLSearchParams({ error: feil, error_description: tekst, state: app.state }), 'Cache-Control': 'no-store' });
    res.end();
    return true;
  };

  /** Finner eller lager brukeren for Skjold-kontoen. */
  function brukerFor(meta, m) {
    let b = store.brukere.medSub(meta.sub);
    if (b) {
      store.brukere.endre(b.id, { navn: meta.name || b.navn, epost: meta.email || b.epost, bilde: meta.picture || b.bilde });
      return store.brukere.hent(b.id);
    }
    const første = store.brukere.antall() === 0;
    // Brukernavnet: delen før @ i e-posten, gjort unikt.
    const grunn = (String(meta.email || meta.name || 'skjold').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '') || 'skjold').slice(0, 30);
    let navn = grunn, n = 2;
    while (store.brukere.medNavn(navn)) navn = grunn + n++;
    b = store.brukere.lag({ brukernavn: navn, navn: meta.name || navn, sub: meta.sub, epost: meta.email, bilde: meta.picture,
      rolle: !m.barn && (første || EIER.test(m.role || '')) ? 'admin' : 'bruker' });
    log(`Ny bruker fra Skjold: ${navn}${b.rolle === 'admin' ? ' (administrator)' : ''}`);
    return b;
  }

  return {
    klar,
    async håndter(req, res, url) {
      const p = url.pathname;
      if (!p.startsWith('/api/auth/skjold/')) return false;
      const app = p === '/api/auth/skjold/start' && url.searchParams.get('client') ? appForesporsel(Object.fromEntries(url.searchParams)) : null;
      if (app && app.error) return side(res, 400, 'Kan ikke logge inn', esc(app.error)), true;
      if (!klar()) {
        if (app) return tilAppFeil(res, app, 'skjold_login_failed', 'Serveren er ikke koblet til Skjold Cloud ennå.');
        return side(res, 503, 'Ikke klar ennå', 'Skjold Huske er ikke koblet til Skjold Cloud. En administrator kan koble til under Innstillinger → Skjold Cloud.'), true;
      }

      if (p === '/api/auth/skjold/start' && req.method === 'GET') {
        const b = base(req);
        if (!b) return side(res, 400, 'Ukjent adresse', 'Åpne Skjold Huske med vanlig adresse og prøv igjen.'), true;
        const redirect_uri = await cloud.webRedirect(b);
        const oidc = cloud.oidc(), d = await endepunkter();
        const state = b64u(crypto.randomBytes(18)), verifier = b64u(crypto.randomBytes(32));
        // Startet fra Skjold Cloud («Åpne» i Mine tjenester, initiate_login_uri): prøv stille innlogging (prompt=none) først.
        const tp = tredjepartStart(url, trim(oidc.issuer || cloud.issuer()));
        for (const [s, f] of flows) if (Date.now() - f.at > 15 * 60e3) flows.delete(s);
        while (flows.size >= MAKS_FLYTER) flows.delete(flows.keys().next().value);   // ingen kan fylle minnet
        // Bare når tilbakeadressen er på samme adresse som nettleseren står på, kan informasjonskapselen følge med tilbake.
        let bind = '';
        try { if (new URL(redirect_uri).origin === new URL(b).origin) bind = b64u(crypto.randomBytes(18)) } catch (e) { /* ugyldig */ }
        flows.set(state, { verifier, redirect_uri, bind, tilbake: trygTil(tp.til || url.searchParams.get('til') || '/'), at: Date.now(), stille: tp.stille && !app, app });
        // passkey=1: «Logg inn med Skjold» ber om den universelle Skjold-passkeyen (login_hint=passkey). OIDC-klienten
        // kommer alltid fra koblingen til Skjold Cloud, så hintet går bare dit.
        const passkey = url.searchParams.get('passkey') === '1';
        const metode = url.searchParams.get('metode');
        const q = new URLSearchParams({ response_type: 'code', client_id: oidc.client_id, redirect_uri, scope: 'openid profile email', state,
          code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
          ...(['qr', 'passord', 'reset', 'meny'].includes(metode) ? { login_hint: metode } : passkey ? { login_hint: 'passkey' } : {}), ...(tp.stille ? { prompt: 'none' } : {}) });
        const sikker = redirect_uri.startsWith('https://') ? '; Secure' : '';
        res.writeHead(302, { Location: d.authorization_endpoint + '?' + q, 'Cache-Control': 'no-store',
          ...(bind ? { 'Set-Cookie': `${FLYT}=${bind}; Path=/api/auth/skjold; Max-Age=900; HttpOnly; SameSite=Lax${sikker}` } : {}) });
        return res.end(), true;
      }

      if (p === CALLBACK && req.method === 'GET') {
        const state = url.searchParams.get('state') || '', f = flows.get(state);
        flows.delete(state);
        if (!f || Date.now() - f.at > 15 * 60e3 || (f.bind && !likTekst(flytCookie(req), f.bind))) return side(res, 400, 'Innloggingen gikk ut', 'Start innloggingen på nytt.'), true;
        // Stille innlogging uten Skjold-økt: vis vanlig innlogging i stedet.
        const appFeil = (tittel, tekst) => (f.app ? tilAppFeil(res, f.app, /avbrutt/i.test(tittel) ? 'access_denied' : 'skjold_login_failed', tekst) : null);
        if (f.stille && STILLE_FEIL.test(url.searchParams.get('error') || '')) {
          res.writeHead(302, { Location: '/api/auth/skjold/start?passkey=1&til=' + encodeURIComponent(f.tilbake), 'Cache-Control': 'no-store' });
          return res.end(), true;
        }
        if (url.searchParams.get('error')) return appFeil('Innloggingen ble avbrutt', 'Skjold Cloud ga ikke tilgang.') || (side(res, 403, 'Innloggingen ble avbrutt', 'Skjold Cloud ga ikke tilgang.'), true);
        let u, idt = {};
        try {
          const oidc = cloud.oidc(), d = await endepunkter();
          const tr = await fetchImpl(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, signal: AbortSignal.timeout(15000),
            body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: f.redirect_uri, client_id: oidc.client_id, client_secret: oidc.client_secret || '', code_verifier: f.verifier }) });
          const tok = await tr.json().catch(() => ({}));
          if (!tr.ok || !tok.access_token) throw new Error('token: ' + (tok.error || tr.status));
          idt = idTokenInnhold(tok.id_token);   // sid (felles utlogging)
          const ur = await fetchImpl(d.userinfo_endpoint, { headers: { authorization: 'Bearer ' + tok.access_token, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
          u = await ur.json().catch(() => ({}));
          if (!ur.ok || !u.sub) throw new Error('userinfo: ' + ur.status);
        } catch (e) {
          log('Innlogging med Skjold feilet: ' + e.message);
          return appFeil('Innloggingen feilet', 'Fikk ikke svar fra Skjold Cloud. Prøv igjen.') || (side(res, 502, 'Innloggingen feilet', 'Fikk ikke svar fra Skjold Cloud. Prøv igjen.'), true);
        }
        const m = await medlem(u.sub, u.email);
        if (!m) {
          log('Avviste innlogging med Skjold: ' + (u.email || u.sub) + ' har ikke tilgang');
          return appFeil('Ingen tilgang', 'Kontoen din har ikke tilgang til denne Skjold Huske. Be eieren dele den med deg i Skjold Cloud.')
            || (side(res, 403, 'Ingen tilgang', 'Kontoen din har ikke tilgang til denne Skjold Huske. Be eieren dele den med deg i Skjold Cloud.'), true);
        }
        const meta = { sub: u.sub, email: u.email || m.email || '', name: u.name || m.name || '', picture: bilde(u.picture || m.picture) };
        // Barneprofiler fra Skjold Cloud blir aldri administrator her.
        const fam = skjoldClaims({ ...idt, ...u });
        const b = brukerFor(meta, fam.barn ? { ...m, role: 'member', barn: true } : m);
        if (f.app && appKode) {
          // Appen: ingen økt i nettleseren, bare en engangskode tilbake til appen.
          log('Innlogget med Skjold i appen: ' + b.brukernavn);
          res.writeHead(302, { Location: appKode(b.id, f.app), 'Cache-Control': 'no-store' });
          return res.end(), true;
        }
        startØkt(res, b.id, 'skjold', f.redirect_uri.startsWith('https://'), typeof idt.sid === 'string' ? idt.sid.slice(0, 200) : '');
        log('Innlogget med Skjold: ' + b.brukernavn);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Refresh: '0; url=' + f.tilbake });
        return res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${esc(f.tilbake)}"><title>Skjold Huske</title><body style="background:#0b0b0c"><a href="${esc(f.tilbake)}" style="color:#f0c46a;font:15px system-ui">Fortsett</a>`), true;
      }
      return false;
    },
  };
}

module.exports = { lagSkjoldLogin, trygTil };
