import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { lagTryggFetch, lesMaks } from './trygg-tilkobling.js';
import { privateIp } from './kalender.js';

// Delte sider mellom personer, innlogging med SSO (OpenID Connect) og import via Notion-API-et.
const rid = () => crypto.randomBytes(5).toString('base64url');
// Bildetypen ut fra de første bytene (når serveren bare sier octet-stream).
export function bildeType(b) {
  if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 6 && b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
const KEEP = ['parent', 'fav', 'private', 'trashed'];   // eierens egne felt som ikke overskrives av andre

export function createCollab({ db, send, readJson, audit, isAdmin, ssoRole = async () => 'member', settings, saveWs, workspace, FILES, cors, hash, skjold, publicBase, onLogin = () => {},
  offentligFetch = lagTryggFetch({ forbudt: privateIp, sjekk: u => { if (new URL(u).protocol !== 'https:') throw Object.assign(new Error('Bare https'), { code: 'EFORBUDT' }); } }) }) {
  const userByEmail = async email => (await db.query('SELECT id, email FROM users WHERE email=$1', [String(email || '').toLowerCase().trim()])).rows[0];
  const userBySub = async sub => (await db.query('SELECT id, email FROM users WHERE skjold_sub=$1', [String(sub)])).rows[0];

  // ---------- SSO (OIDC authorization code) ----------
  // To leverandører: egen OIDC (Authentik, Keycloak …) og «Logg inn med Skjold» fra Skjold Cloud-koblingen.
  //
  // Slik kommer økten trygt tilbake til den som startet:
  // 1. Klienten lager en hemmelighet (verifier) og sender bare SHA-256-hashen (challenge) i start-adressen.
  // 2. Start setter en informasjonskapsel i nettleseren. Svaret fra innloggingstjenesten godtas bare i samme nettleser,
  //    så en videresendt adresse til innloggingstjenesten hjelper ikke.
  // 3. Etter innloggingen får nettleseren en engangskode, og den sendes bare dit innloggingen ble startet fra:
  //    appen (skjoldnotat://), Mac-appen (127.0.0.1) eller web-appen (samme opphav). Appene viser en bekreftelse først.
  // 4. Klienten bytter koden og verifieren mot tokenet (POST /api/sso/token). Kjenner noen bare state, får de ingenting.
  let publishLogin = null;   // settes av publisering.js
  const TID = 10 * 60000;    // en innlogging må fullføres innen ti minutter
  const pending = new Map();   // state -> { provider, challenge, binder, kode, resultat, redirect, verifier, nonce, at, … }
  setInterval(() => { for (const [k, v] of pending) if (Date.now() - v.at > TID) pending.delete(k); }, 60000).unref();
  const GAMMEL = 'Denne versjonen av Skjold Notat er for gammel til å logge inn med Skjold eller SSO. Oppdater appen og prøv igjen.';
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('base64url');
  // Sammenligner to strenger uten å lekke hvor like de er (begge hashes først, så lengden er lik).
  const lik = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
  const tilfeldig = () => crypto.randomBytes(32).toString('base64url');
  const utløpt = p => !p || Date.now() - p.at > TID;
  // Informasjonskapselen som binder innloggingen til nettleseren som startet den. Én per innlogging.
  const kakeNavn = state => 'notat_sso_' + sha(state).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
  const kake = (navn, verdi, sikker, alder = TID / 1000) => `${navn}=${verdi}; Path=/api/; HttpOnly; SameSite=Lax; Max-Age=${alder}${sikker ? '; Secure' : ''}`;
  const lesKake = (req, navn) => {
    for (const d of String(req.headers.cookie || '').split(/;\s*/)) { const i = d.indexOf('='); if (i > 0 && d.slice(0, i) === navn) return d.slice(i + 1); }
    return '';
  };
  const opphav = u => { try { return new URL(u).origin; } catch { return ''; } };
  // Adresser på hjemmenettet (privat IP, localhost, .local). En angriper kan ikke ta imot noe der.
  const privat = o => {
    let h; try { h = new URL(o).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return false; }
    const ip = h.split('.');
    if (ip.length === 4 && ip.every(x => /^\d{1,3}$/.test(x) && +x < 256)) {
      const [a, b] = ip.map(Number);
      return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
    }
    return h === 'localhost' || h === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(h) || h.endsWith('.local');
  };
  // Mac-appen tar imot koden på 127.0.0.1 (electron/main.cjs). Ingen andre adresser godtas.
  const gyldigRetur = r => /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/innlogget$/.test(r || '');
  const enhetNavn = s => String(s || '').replace(/[^\p{L}\p{N} .,'()-]/gu, '').trim().slice(0, 40);

  // Claims fra familiekontoen i Skjold Cloud (skjold/sky/README.md, «Kontrakten for tjenestene»).
  const skjoldClaims = c => Object.fromEntries(['skjold_rolle', 'barn', 'skjold_grenser', 'skjold_tilgang', 'skjold_tjenester'].filter(k => c[k] !== undefined).map(k => [k, c[k]]));
  const ssoOn = () => !!(settings.oidc_issuer && settings.oidc_client_id);
  const requestBase = req => `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const ssoBase = req => settings.public_url?.replace(/\/$/, '') || requestBase(req);
  const providers = {
    sso: () => ssoOn() ? { issuer: settings.oidc_issuer, client_id: settings.oidc_client_id, client_secret: settings.oidc_client_secret, label: settings.oidc_name || 'SSO',
      callback: '/api/sso/callback', base: ssoBase, audit: 'login_sso', mayCreate: async () => settings.oidc_auto_create === 'true' } : null,
    skjold: () => { const o = skjold?.oidc(); return o ? { issuer: o.issuer, client_id: o.client_id, client_secret: o.client_secret, label: 'Skjold',
      callback: '/api/auth/skjold/callback', base: req => skjold.publicUrl() || (publicBase ? publicBase(req) : ssoBase(req)), audit: 'login_skjold',
      mayCreate: email => skjold.isMember(email) } : null; }
  };
  // Opphav web-appen kan få koden levert til: adressen innloggingstjenesten går tilbake til, de kjente offentlige
  // adressene, og adresser på hjemmenettet. Ikke hva som helst fra Host-feltet, for det kan en angriper sette selv.
  const kjentOpphav = (o, mål) => o === mål || privat(o) || [settings.public_url, skjold?.publicUrl?.(), skjold?.baseUrl?.()].filter(Boolean).map(opphav).includes(o);
  const discovery = async issuer => (await fetch(issuer.replace(/\/$/, '') + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) })).json();
  const APP_RETURN = 'skjoldnotat://innlogget';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Enkel side i nettleseren. knapper: [[adresse, tekst, hoved?]]. lukk: vinduet lukker seg selv (nettleseren).
  const html = (res, code, msg, { knapper = [], lukk = false, tittel = '', script = '', headers = {} } = {}) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers });
    const knapp = ([href, tekst, hoved]) => `<a href="${esc(href)}" style="display:inline-block;margin:8px 4px 0;padding:12px 22px;border-radius:22px;${hoved ? 'background:#f2f2ee;color:#0b0b0c' : 'border:1px solid #55554f;color:#f2f2ee'};text-decoration:none;font-weight:600">${esc(tekst)}</a>`;
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skjold Notat</title><body style="font:16px Sora,-apple-system,system-ui,sans-serif;background:#0b0b0c;color:#f2f2ee;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div style="max-width:420px;padding:24px"><div style="font-size:40px">${code === 200 ? (tittel ? '🔐' : '✓') : '⚠️'}</div>${tittel ? `<h1 style="font-size:20px;margin:8px 0">${esc(tittel)}</h1>` : ''}<p style="line-height:1.5">${esc(msg)}</p>${knapper.length ? `<p>${knapper.map(knapp).join('')}</p>` : ''}</div>${script}${lukk ? '<script>setTimeout(()=>window.close(),1500)</script>' : ''}`);
  };
  // Adressen appen sendes tilbake til (skjoldnotat:// eller Mac-appens 127.0.0.1), med svaret i adressen.
  const returTil = (p, state, felt) => {
    const u = new URL(p.retur || APP_RETURN);
    u.searchParams.set('state', state);
    for (const [k, v] of Object.entries(felt)) u.searchParams.set(k, v);
    return u.toString();
  };
  // Feil i nettleseren: appene får en knapp tilbake med feilen, web-appen får den levert som koden.
  const feilside = (res, p, state, msg, headers = {}) => {
    if (p && (p.app || p.retur)) return html(res, 400, msg, { headers, knapper: [[returTil(p, state, { feil: msg }), 'Tilbake til Skjold Notat', true]] });
    if (p?.fra) { res.writeHead(302, { Location: `${p.fra}/api/sso/ferdig?${new URLSearchParams({ state, feil: msg })}`, 'Cache-Control': 'no-store', ...headers }); return res.end(); }
    html(res, 400, msg, { headers });
  };

  // Siste steg i starten: informasjonskapselen settes, og nettleseren sendes til innloggingstjenesten.
  const tilTjenesten = async (req, res, p, state, e) => {
    try {
      const d = await discovery(p.issuer), binder = tilfeldig();
      Object.assign(e, { binder: sha(binder), verifier: tilfeldig(), nonce: rid() });
      const u = new URL(d.authorization_endpoint);
      Object.entries({ response_type: 'code', client_id: p.client_id, redirect_uri: e.redirect, scope: 'openid email profile', state, nonce: e.nonce,
        code_challenge: sha(e.verifier), code_challenge_method: 'S256', ...(e.prompt ? { prompt: e.prompt } : {}), ...(e.metode ? { login_hint: e.metode } : {}) }).forEach(([k, v]) => u.searchParams.set(k, v));
      res.writeHead(302, { Location: u.toString(), 'Cache-Control': 'no-store', 'Set-Cookie': kake(kakeNavn(state), binder, e.redirect.startsWith('https:')) }); res.end();
    } catch { html(res, 502, 'Fikk ikke kontakt med innloggingstjenesten.'); }
  };

  const ssoStart = name => async (req, res, _uid, _params, ekstra = null) => {
    const p = providers[name]();
    if (!p) return html(res, 400, name === 'skjold' ? 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.' : 'SSO er ikke satt opp på serveren.');
    const q = new URL(req.url, 'http://x').searchParams;
    const state = ekstra?.state || q.get('state');
    if (!/^[\w-]{16,128}$/.test(state || '')) return html(res, 400, 'Ugyldig forespørsel.');
    let e = pending.get(state);
    if (e && utløpt(e)) { pending.delete(state); e = null; }
    if (e && e.provider !== name) return html(res, 400, 'Ugyldig forespørsel.');
    // Andre steg: samme innlogging, sendt videre til adressen innloggingstjenesten går tilbake til, så informasjonskapselen
    // havner der svaret kommer. hopp er engangs.
    if (q.get('hopp')) {
      if (!e?.hopp || !lik(q.get('hopp'), e.hopp)) return html(res, 400, 'Innloggingen har utløpt. Prøv igjen fra Skjold Notat.');
      delete e.hopp;
      return tilTjenesten(req, res, p, state, e);
    }
    // Hver innlogging kan bare startes én gang.
    if (e?.startet) return html(res, 400, 'Denne innloggingen er allerede startet. Prøv igjen fra Skjold Notat.');
    if (!e) {
      // Startet av en klient: hashen av klientens hemmelighet kreves. Eldre apper sender den ikke.
      // initiate (under) lager tilstanden selv og leverer koden til nettleseren som startet.
      const challenge = q.get('challenge') || '';
      if (!ekstra?.initiate && !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return html(res, 400, GAMMEL);
      e = { provider: name, ...(ekstra?.initiate ? {} : { challenge }), at: Date.now() };
      pending.set(state, e);
    }
    // prompt=none: stille innlogging (Skjold Cloud svarer login_required når ingen er logget inn der). Bare for
    // initiate-flyten, der serveren selv lager tilstanden. Fra adressen godtas bare «login».
    const prompt = ekstra?.prompt || (q.get('prompt') === 'login' ? 'login' : '');
    const redirect = p.base(req) + p.callback, mål = opphav(redirect), her = requestBase(req);
    if (name === 'skjold' && ['passkey', 'qr', 'passord', 'reset'].includes(q.get('metode'))) e.metode = q.get('metode');
    Object.assign(e, { startet: true, redirect, ...(prompt ? { prompt } : {}), ...(ekstra?.initiate ? { initiate: ekstra.initiate } : {}) });
    // Hvor koden skal leveres: mobilappen (app=1), Mac-appen (retur=127.0.0.1) eller web-appen (opphavet start ble åpnet fra).
    if (!e.publish && !e.initiate) {
      if (q.get('app') === '1') e.app = true;
      else if (q.get('retur')) { if (!gyldigRetur(q.get('retur'))) { pending.delete(state); return html(res, 400, 'Ugyldig forespørsel.'); } e.retur = q.get('retur'); }
      else if (kjentOpphav(her, mål)) e.fra = her;
      else { pending.delete(state); return html(res, 400, `Åpne Skjold Notat på ${mål} og logg inn der.`); }
      e.enhet = enhetNavn(q.get('enhet')) || (e.app ? 'mobilen' : e.retur ? 'Mac-appen' : '');
    }
    if (her !== mål) {
      e.hopp = tilfeldig();
      const u = new URL(name === 'skjold' ? '/api/auth/skjold/start' : '/api/sso/start', mål);
      u.searchParams.set('state', state); u.searchParams.set('hopp', e.hopp);
      res.writeHead(302, { Location: u.toString(), 'Cache-Control': 'no-store' }); return res.end();
    }
    return tilTjenesten(req, res, p, state, e);
  };
  // Innlogging startet fra Skjold Cloud («Mine tjenester»): tilbake til web-appen med engangskoden.
  // Feiler den stille innloggingen (login_required …), viser appen innloggingssiden som vanlig.
  const tilAppen = (res, p, felt, headers = {}) => {
    const u = new URL(p.initiate.target || '/', p.initiate.origin);
    for (const [k, v] of Object.entries(felt)) u.searchParams.set(k, v);
    res.writeHead(302, { Location: u.toString(), 'Cache-Control': 'no-store', ...headers }); res.end();
  };
  const ssoCallback = name => async (req, res) => {
    const q = new URL(req.url, 'http://x').searchParams, state = q.get('state') || '', p = pending.get(state), prov = providers[name]();
    if (utløpt(p) || p.provider !== name || !p.binder) return html(res, 400, 'Innloggingen har utløpt. Prøv igjen fra Skjold Notat.');
    // Svaret må komme til samme nettleser som startet innloggingen (informasjonskapselen fra start).
    const navn = kakeNavn(state), binder = lesKake(req, navn), fjern = { 'Set-Cookie': kake(navn, '', p.redirect?.startsWith('https:'), 0) };
    if (!binder || !lik(sha(binder), p.binder)) { pending.delete(state); return html(res, 400, 'Innloggingen ble startet i en annen nettleser. Start den på nytt fra Skjold Notat.', { headers: fjern }); }
    delete p.binder;
    if (!prov) { pending.delete(state); return feilside(res, p, state, 'Innloggingen er ikke lenger slått på', fjern); }
    if (q.get('error')) {
      pending.delete(state);
      if (p.initiate) return tilAppen(res, p, { skjold_innlogging_feil: String(q.get('error')).replace(/[^a-z_]/g, '').slice(0, 40) }, fjern);
      return feilside(res, p, state, 'Innloggingen ble avbrutt.', fjern);
    }
    try {
      const d = await discovery(prov.issuer);
      const tr = await fetch(d.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: p.redirect, client_id: prov.client_id, client_secret: prov.client_secret, code_verifier: p.verifier }) });
      const tok = await tr.json(); if (!tr.ok) throw new Error(tok.error_description || tok.error || 'tokenfeil');
      let claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
      if (claims.nonce !== p.nonce || claims.aud !== prov.client_id && !(Array.isArray(claims.aud) && claims.aud.includes(prov.client_id))) throw new Error('Ugyldig ID-token');
      if (!claims.email && d.userinfo_endpoint) claims = { ...claims, ...(await (await fetch(d.userinfo_endpoint, { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) };
      if (!claims.email) throw new Error('Innloggingstjenesten sendte ingen e-post');
      // Innlogging for en publisert side: bare brukere på serveren eller medlemmer av Skjold-kontoen. Ingen økt i appen.
      if (p.publish) {
        pending.delete(state);
        const member = (claims.sub && await userBySub(claims.sub)) || await userByEmail(claims.email) || await skjold?.isMember?.(claims.email);
        if (!member) return html(res, 403, 'Siden er bare for brukere av denne Skjold-kontoen.', { headers: fjern });
        audit(null, 'published_login', claims.email);
        return publishLogin ? publishLogin(req, res, p.publish, claims) : html(res, 400, 'Ikke tilgjengelig.');
      }
      let melding;
      if (name === 'skjold' && p.linkUid) {
        // Koble Skjold til en lokal konto. Koblingen lagres først når appen som startet den, har byttet koden (POST /api/sso/token).
        if (!claims.sub) throw new Error('Skjold sendte ingen bruker-ID');
        const other = await userBySub(claims.sub);
        if (other && other.id !== p.linkUid) throw new Error('Denne Skjold-kontoen er allerede koblet til en annen bruker');
        p.resultat = { link: { sub: claims.sub, name: claims.name || null, picture: claims.picture || null, email: claims.email } };
        melding = `Du kobler Skjold-kontoen ${claims.email} til Skjold Notat på ${p.enhet || 'denne enheten'}.`;
      } else {
        // Kontoen finnes først på skjold_sub, så på e-post.
        // Eieren av Skjold-koblingen blir administrator. Ellers følger rollen reglene i setup.js.
        let u = (name === 'skjold' && claims.sub && await userBySub(claims.sub)) || await userByEmail(claims.email);
        const barn = name === 'skjold' && (claims.barn === true || claims.skjold_rolle === 'barn');
        const role = barn ? 'member' : await ssoRole(claims.email, name);
        if (!u) {
          if (role !== 'admin' && !(await prov.mayCreate(claims.email))) throw new Error('Ingen konto for ' + claims.email);
          u = (await db.query('INSERT INTO users(email, pw_hash, role) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET email=excluded.email RETURNING id, email', [claims.email.toLowerCase().trim(), hash(crypto.randomBytes(24).toString('hex')), role])).rows[0];
        } else if (role === 'admin' && name === 'skjold' && !barn) await db.query("UPDATE users SET role='admin' WHERE id=$1", [u.id]);
        if (name === 'skjold') {
          await db.query('UPDATE users SET skjold_sub=$2, name=coalesce($3, name), picture=coalesce($4, picture) WHERE id=$1', [u.id, claims.sub || null, claims.name || null, claims.picture || null]);
          // Familiekontoen i Skjold Cloud: rolle, barn, grenser og tjenester lagres. En barneprofil blir aldri administrator.
          await db.query('UPDATE users SET skjold_claims=$2 WHERE id=$1', [u.id, JSON.stringify(skjoldClaims(claims))]);
          if (barn) await db.query("UPDATE users SET role='member' WHERE id=$1 AND role='admin'", [u.id]);
        }
        // Økten lages først når koden byttes (POST /api/sso/token).
        p.resultat = { uid: u.id, email: u.email, sid: name === 'skjold' && claims.sid ? String(claims.sid) : null };
        melding = `Du logger inn i Skjold Notat på ${p.enhet || 'denne enheten'} som ${u.email}.`;
      }
      const kode = tilfeldig();
      Object.assign(p, { kode: sha(kode), at: Date.now() });
      if (p.initiate) return tilAppen(res, p, { skjold_innlogging: state, skjold_kode: kode }, fjern);
      // Appene: bekreftelse før koden går til appen. Var det ikke deg, gir «Avbryt» ingenting.
      if (p.app || p.retur) return html(res, 200, melding + ' Var det deg som startet innloggingen? Hvis ikke, trykk Avbryt.', { tittel: 'Var det deg?', headers: fjern,
        knapper: [[returTil(p, state, { kode }), 'Ja, fortsett', true], [returTil(p, state, { avbrutt: '1' }), 'Avbryt']] });
      res.writeHead(302, { Location: `${p.fra}/api/sso/ferdig?${new URLSearchParams({ state, kode })}`, 'Cache-Control': 'no-store', ...fjern }); res.end();
    } catch (e) {
      pending.delete(state);
      if (p.initiate) return tilAppen(res, p, { skjold_innlogging_feil: 'server_error' }, fjern);
      feilside(res, p, state, e.message, fjern);
    }
  };
  // Web-appen: siden leverer koden til web-appen i samme nettleser og på samme opphav (BroadcastChannel og opener).
  const ferdigSide = (req, res) => html(res, 200, 'Du er ferdig her. Gå tilbake til Skjold Notat.', { lukk: true, script:
    `<script>(function(){var q=new URLSearchParams(location.search),m={type:'skjold-notat-sso',state:q.get('state'),kode:q.get('kode'),feil:q.get('feil')};try{history.replaceState(null,'',location.pathname)}catch(e){}try{var k=new BroadcastChannel('skjold-notat-sso');k.postMessage(m);setTimeout(function(){k.close()},500)}catch(e){}try{window.opener&&window.opener.postMessage(m,location.origin)}catch(e){}})()</script>` });
  // Bytter engangskoden (og verifieren) mot tokenet, eller fullfører «Koble til Skjold-konto». Bare én gang.
  const byttKode = async (req, res) => {
    const b = await readJson(req).catch(() => ({})), state = String(b?.state || ''), p = pending.get(state);
    if (utløpt(p) || !p.kode || !p.resultat) return send(res, 404, { error: 'Innloggingen har utløpt. Prøv igjen.' });
    // Innlogging fra Skjold Cloud (initiate) har ingen klient-hemmelighet: der er koden levert til nettleseren som startet.
    const okKode = lik(sha(String(b.kode || '')), p.kode), okVerifier = p.initiate ? true : !!p.challenge && lik(sha(String(b.verifier || '')), p.challenge);
    if (!okKode || !okVerifier) {
      p.feil = (p.feil || 0) + 1; if (p.feil >= 5) pending.delete(state);
      return send(res, 403, { error: 'Innloggingen kunne ikke bekreftes. Prøv igjen.' });
    }
    pending.delete(state);
    const r = p.resultat;
    if (r.link) {
      const other = await userBySub(r.link.sub);
      if (other && other.id !== p.linkUid) return send(res, 400, { error: 'Denne Skjold-kontoen er allerede koblet til en annen bruker' });
      await db.query('UPDATE users SET skjold_sub=$2, name=coalesce($3, name), picture=coalesce($4, picture) WHERE id=$1', [p.linkUid, r.link.sub, r.link.name, r.link.picture]);
      audit(p.linkUid, 'skjold_linked', r.link.email);
      return send(res, 200, { linked: true });
    }
    const prov = providers[p.provider]();
    if (!prov) return send(res, 400, { error: 'Innloggingen er ikke lenger slått på' });
    const token = crypto.randomBytes(32).toString('hex');
    // sid fra Skjold brukes av felles utlogging (cloud.js) til å finne økten.
    await db.query('INSERT INTO sessions(token, user_id, user_agent, via, skjold_sid) VALUES ($1,$2,$3,$4,$5)', [token, r.uid, prov.label + ' · ' + String(req.headers['user-agent'] || '').slice(0, 180), p.provider, r.sid]);
    audit(r.uid, prov.audit, prov.label);
    Promise.resolve(onLogin({ uid: r.uid, ua: req.headers['user-agent'], email: r.email, via: prov.label })).catch(() => {});
    send(res, 200, { token, email: r.email });
  };

  // ---------- Notion-API ----------
  const NOTION = 'https://api.notion.com/v1';
  const notion = async (token, p, body) => {
    const r = await fetch(NOTION + p, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => { throw Object.assign(new Error('Fikk ikke kontakt med api.notion.com fra serveren'), { code: 502 }); });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error('Notion: ' + (j.message || r.status)), { code: r.status === 401 ? 400 : 502 });
    return j;
  };
  const rich = a => (a || []).map(t => t.plain_text).join('');
  // Bilder fra Notion lastes ned til serveren. Adressen kommer fra Notion-svaret, så den hentes med SSRF-vern
  // (bare https, ingen private adresser, sjekk ved hver tilkobling og omdirigering), høyst 25 MB, og bare bilder.
  async function storeRemote(url, uid) {
    try {
      const r = await offentligFetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) { try { await r.body?.cancel() } catch {} return url; }
      let mime = String(r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      const bilde = m => /^image\/(png|jpe?g|gif|webp|avif|heic|heif|bmp)$/.test(m);
      if (!bilde(mime) && !/^(application|binary)\/octet-stream$/.test(mime)) { try { await r.body?.cancel() } catch {} return url; }
      const buf = await lesMaks(r, 25 * 1024 * 1024), id = crypto.randomBytes(18).toString('base64url');
      if (!bilde(mime)) { mime = bildeType(buf); if (!mime) return url; }
      fs.writeFileSync(path.join(FILES, id), buf);
      await db.query('INSERT INTO files(id, user_id, name, mime, size) VALUES ($1,$2,$3,$4,$5)', [id, uid, 'notion-bilde', mime, buf.length]);
      return `/api/files/${id}`;
    } catch { return url; }
  }
  async function notionBlocks(token, id, uid, depth = 0) {
    const out = []; let cursor;
    do {
      const j = await notion(token, `/blocks/${id}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
      for (const b of j.results) {
        const v = b[b.type] || {}, text = rich(v.rich_text);
        const push = x => out.push({ id: rid(), ...x });
        switch (b.type) {
          case 'paragraph': push({ type: 'p', text }); break;
          case 'heading_1': case 'heading_2': case 'heading_3': push({ type: 'h', text }); break;
          case 'bulleted_list_item': case 'numbered_list_item': push({ type: 'li', text }); break;
          case 'to_do': push({ type: 'todo', text, done: !!v.checked }); break;
          case 'quote': push({ type: 'quote', text }); break;
          case 'callout': push({ type: 'callout', icon: v.icon?.emoji || '💡', text }); break;
          case 'code': push({ type: 'callout', icon: '⌨️', text }); break;
          case 'equation': push({ type: 'math', text: v.expression }); break;
          case 'divider': push({ type: 'divider', text: '' }); break;
          case 'toggle': {
            const kids = b.has_children && depth < 2 ? await notionBlocks(token, b.id, uid, depth + 1) : [];
            push({ type: 'toggle', text, body: kids.map(k => k.text).filter(Boolean).join('\n') }); break;
          }
          case 'image': { const u = v.type === 'external' ? v.external.url : v.file?.url; if (u) push({ type: 'image', url: v.type === 'file' ? await storeRemote(u, uid) : u, text: rich(v.caption) }); break; }
          case 'bookmark': case 'link_preview': push({ type: 'p', text: v.url }); break;
          default: if (text) push({ type: 'p', text });
        }
      }
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    return out;
  }

  const routes = {
    // ----- Deling -----
    'POST /api/shares': async (req, res, uid) => {
      const { pageId, email, role = 'edit' } = await readJson(req);
      const m = await userByEmail(email);
      if (!m) return send(res, 404, { error: 'Fant ingen bruker med den e-posten på serveren. Legg dem til under Personer først.' });
      if (m.id === uid) return send(res, 400, { error: 'Du eier allerede siden' });
      if (!(await workspace(uid)).pages?.[pageId]) return send(res, 404, { error: 'Siden er ikke synket ennå – prøv igjen om et øyeblikk' });
      await db.query('INSERT INTO shares(owner_id, page_id, member_id, role) VALUES ($1,$2,$3,$4) ON CONFLICT (owner_id, page_id, member_id) DO UPDATE SET role=$4', [uid, pageId, m.id, role === 'read' ? 'read' : 'edit']);
      audit(uid, 'page_shared', `${pageId} → ${m.email}`); send(res, 200, { ok: true });
    },
    'POST /api/shares/list': async (req, res, uid) => {
      const { pageId } = await readJson(req);
      send(res, 200, (await db.query('SELECT s.member_id, u.email, u.name, u.picture, s.role FROM shares s JOIN users u ON u.id=s.member_id WHERE owner_id=$1 AND page_id=$2 ORDER BY u.email', [uid, pageId])).rows);
    },
    'POST /api/shares/remove': async (req, res, uid) => {
      const { pageId, memberId } = await readJson(req);
      await db.query('DELETE FROM shares WHERE owner_id=$1 AND page_id=$2 AND member_id=$3', [uid, pageId, memberId]); send(res, 200, { ok: true });
    },
    'GET /api/shared': async (req, res, uid) => {
      const rows = (await db.query('SELECT s.owner_id, s.page_id, s.role, s.created_at, u.email, u.name, u.picture FROM shares s JOIN users u ON u.id=s.owner_id WHERE member_id=$1 ORDER BY s.created_at DESC', [uid])).rows;
      const out = [];
      for (const r of rows) { const p = (await workspace(r.owner_id)).pages?.[r.page_id]; if (p && !p.trashed) out.push({ ownerId: r.owner_id, owner: r.email, ownerName: r.name, ownerPicture: r.picture, pageId: r.page_id, role: r.role, since: r.created_at, page: p }); }
      send(res, 200, out);
    },
    'POST /api/shared/save': async (req, res, uid) => {
      const { ownerId, pageId, page } = await readJson(req);
      const s = (await db.query('SELECT role FROM shares WHERE owner_id=$1 AND page_id=$2 AND member_id=$3', [ownerId, pageId, uid])).rows[0];
      if (!s || s.role !== 'edit') return send(res, 403, { error: 'Du har bare lesetilgang' });
      await saveWs(ownerId, d => { const cur = d.pages?.[pageId]; if (!cur) return d;
        const keep = Object.fromEntries(KEEP.filter(k => k in cur).map(k => [k, cur[k]]));
        const incoming = Object.fromEntries(Object.entries(page || {}).filter(([k]) => !KEEP.includes(k)));
        return { ...d, pages: { ...d.pages, [pageId]: { ...incoming, ...keep, t: Date.now() } } }; });
      send(res, 200, { ok: true });
    },

    // ----- SSO -----
    'GET /api/sso/config': async (req, res) => send(res, 200, { enabled: ssoOn(), name: settings.oidc_name || 'SSO', skjold: !!providers.skjold() }),
    'GET /api/sso/start': ssoStart('sso'),
    'GET /api/sso/callback': ssoCallback('sso'),
    'GET /api/auth/skjold/start': ssoStart('skjold'),
    'GET /api/auth/skjold/callback': ssoCallback('skjold'),
    // initiate_login_uri (OIDC Core 4): «Mine tjenester» i Skjold Cloud åpner Notat innlogget med ett klikk.
    // Prøver stille (prompt=none) og sender så nettleseren til web-appen.
    'GET /api/auth/skjold/initiate': async (req, res) => {
      const o = skjold?.oidc(), q = new URL(req.url, 'http://x').searchParams;
      if (!o) return html(res, 400, 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.');
      if (q.get('iss') && q.get('iss').replace(/\/$/, '') !== o.issuer.replace(/\/$/, '')) return html(res, 400, 'Ukjent innloggingstjeneste.');
      const origin = new URL(providers.skjold().base(req)).origin;
      let target = '/';
      try { const t = new URL(q.get('target_link_uri') || '/', origin); if (t.origin === origin && !t.pathname.startsWith('/api/')) target = t.pathname + t.search; } catch { /* ugyldig: forsiden */ }
      return ssoStart('skjold')(req, res, null, [], { state: crypto.randomBytes(18).toString('hex'), prompt: 'none', initiate: { origin, target } });
    },
    // Start «Koble til Skjold-konto» for den som er logget inn. Svaret er tilstanden appen åpner start-adressen med.
    'POST /api/auth/skjold/link': async (req, res, uid) => {
      if (!providers.skjold()) return send(res, 400, { error: 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.' });
      // Hashen av appens hemmelighet, som ved innlogging. Koblingen lagres bare når appen bytter koden med hemmeligheten.
      const { challenge } = await readJson(req).catch(() => ({}));
      if (!/^[A-Za-z0-9_-]{43}$/.test(challenge || '')) return send(res, 400, { error: GAMMEL });
      const state = crypto.randomBytes(18).toString('hex');
      pending.set(state, { provider: 'skjold', linkUid: uid, challenge, at: Date.now() });
      send(res, 200, { state, start: '/api/auth/skjold/start?state=' + state });
    },

    // Den som er logget inn. skjold: kontoen har Skjold. skjold_session: økten er startet med «Logg inn med Skjold».
    // ring: Skjold-ringen vises bare når begge er sanne.
    'GET /api/me': async (req, res, uid) => {
      const u = (await db.query('SELECT id, email, name, picture, role, skjold_sub FROM users WHERE id=$1', [uid])).rows[0];
      if (!u) return send(res, 404, { error: 'Fant ikke brukeren' });
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      const via = token ? (await db.query('SELECT via FROM sessions WHERE token=$1 AND user_id=$2', [token, uid])).rows[0]?.via : null;
      const skjoldAcc = !!u.skjold_sub, skjoldSession = skjoldAcc && via === 'skjold';
      send(res, 200, { id: u.id, email: u.email, name: u.name || '', picture: u.picture || '', role: u.role, skjold: skjoldAcc, skjold_session: skjoldSession, ring: skjoldSession });
    },
    // Eldre apper hentet tokenet her med bare state. Det er stengt: alle som kjente state, kunne hente tokenet.
    'GET /api/sso/poll': async (req, res) => send(res, 410, { error: GAMMEL }),
    'GET /api/sso/ferdig': ferdigSide,
    'POST /api/sso/token': byttKode,

    // ----- Notion-API-import -----
    'POST /api/import/notion': async (req, res, uid) => {
      const { token } = await readJson(req);
      if (!token) return send(res, 400, { error: 'Mangler integrasjonsnøkkel' });
      try {
        const found = []; let cursor;
        do { const j = await notion(token, '/search', { filter: { property: 'object', value: 'page' }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }); found.push(...j.results); cursor = j.has_more ? j.next_cursor : null; } while (cursor && found.length < 500);
        if (!found.length) return send(res, 404, { error: 'Fant ingen sider. Del sidene med integrasjonen i Notion (··· → Tilkoblinger).' });
        const ids = Object.fromEntries(found.map(p => [p.id, 'p' + rid()])), pages = {}, roots = [];
        for (const p of found) {
          const titleProp = Object.values(p.properties || {}).find(x => x.type === 'title');
          const icon = p.icon?.type === 'emoji' ? p.icon.emoji : 'doc', cover = p.cover?.type === 'external' ? `url("${p.cover.external.url}")` : undefined;
          const parent = p.parent?.type === 'page_id' && ids[p.parent.page_id] ? ids[p.parent.page_id] : null;
          pages[ids[p.id]] = { icon, cover, title: rich(titleProp?.title) || 'Uten tittel', props: [], blocks: await notionBlocks(token, p.id, uid), parent, t: Date.now() };
          if (!pages[ids[p.id]].blocks.length) pages[ids[p.id]].blocks = [{ id: rid(), type: 'p', text: '' }];
          if (!parent) roots.push(ids[p.id]);
        }
        audit(uid, 'import_notion_api', String(found.length)); send(res, 200, { pages, roots });
      } catch (e) { send(res, e.code || 502, { error: e.message }); }
    }
  };
  const startPublishLogin = (state, publish) => pending.set(state, { provider: 'skjold', publish, at: Date.now() });
  return { storeRemote, startPublishLogin, onPublishLogin: fn => { publishLogin = fn; }, routes, publicKeys: ['GET /api/sso/config', 'GET /api/sso/start', 'GET /api/sso/callback', 'GET /api/sso/poll', 'GET /api/sso/ferdig', 'POST /api/sso/token', 'GET /api/auth/skjold/start', 'GET /api/auth/skjold/callback', 'GET /api/auth/skjold/initiate'] };
}
