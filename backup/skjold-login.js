// Skjold Backup · «Logg inn med Skjold» (OpenID Connect mot Skjold Cloud, authorization code + PKCE S256).
// Ingen avhengigheter. Bare eieren og dem eieren har delt serveren med i Skjold Cloud slipper inn
// (medlemslisten fra /api/cloud/servers/<id>/members).
//
//   GET  /api/auth/skjold/start?til=/        sender nettleseren til Skjold Cloud
//   GET  /api/auth/skjold/start?qr=<id>&k=…  samme, fra QR-koden på telefonen: godkjenner innloggingen på skjermen
//   GET  /api/auth/skjold/callback           tilbake fra Skjold Cloud
//   POST /api/auth/skjold/qr-godkjenn        telefonen bekrefter at skjermen skal logges inn
//
// Første innlogging med Skjold kan gjøre oppsettet ferdig uten passord (cfg.auth uten hash). Passordet kan settes senere.
'use strict';
const crypto = require('crypto');
const { tredjepartStart, idTokenInnhold, skjoldClaims, STILLE_FEIL } = require('./skjold-cloud-status');
const { CALLBACK } = require('./cloud');

const b64u = b => Buffer.from(b).toString('base64url');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trim = u => String(u || '').replace(/\/+$/, '');
// Innloggingen er bundet til nettleseren som startet den (informasjonskapsel med en tilfeldig verdi), så ingen kan
// sende deg en ferdig tilbakelenke og logge deg inn som seg selv (login-CSRF).
const FLYT = 'skjold_flyt';
const flytCookie = (req) => { for (const d of String(req.headers.cookie || '').split(';')) { const [k, ...v] = d.trim().split('='); if (k === FLYT) return v.join('=') } return '' };
const likTekst = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y) };
const MAKS_FLYTER = 500;
// Hvor nettleseren sendes etter innloggingen: bare en sti her (ikke //annen.vert, /\annen.vert eller linjeskift).
const trygTil = t => /^\/(?![/\\])[\w\-./?=&%#~+,:@!$]*$/.test(String(t || '')) ? String(t) : '/';

module.exports = skjoldLogin;
module.exports.trygTil = trygTil;
function skjoldLogin({ cfg, saveCfg, cloud, auth, log = () => {}, fetchImpl = fetch, membersTtlMs = 5 * 60000 }) {
  const flows = new Map();          // state → { verifier, redirect_uri, back, qr, k, at }
  let members = { t: 0, list: [] };
  let disco = { t: 0, issuer: '', d: null };

  const ready = () => !!(cloud && cloud.connected() && cloud.oidc());

  // Adressen nettleseren bruker. Via tunnelen er det Skjold-adressen.
  function requestBase(req) {
    if (auth.viaTunnel(req) && cloud.publicUrl()) return cloud.publicUrl();
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket && req.socket.encrypted ? 'https' : 'http');
    // Bare Host: X-Forwarded-Host kan settes av hvem som helst på nettet, og adressen meldes til Skjold Cloud.
    const host = String(req.headers.host || '').trim();
    return /^[\w.\-:[\]]+$/.test(host) ? `${proto === 'https' ? 'https' : 'http'}://${host}` : '';
  }

  // OIDC-adressene: fra discovery, ellers standardstiene i Skjold Cloud (/oauth/authorize, /oauth/token, /oauth/userinfo).
  async function endpoints() {
    const iss = trim(cloud.oidc().issuer || cloud.issuer());
    if (disco.d && disco.issuer === iss && Date.now() - disco.t < 3600e3) return disco.d;
    let d = { authorization_endpoint: iss + '/oauth/authorize', token_endpoint: iss + '/oauth/token', userinfo_endpoint: iss + '/oauth/userinfo' };
    try {
      const r = await fetchImpl(iss + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) });
      if (r.ok) { const j = await r.json(); if (j.authorization_endpoint && j.token_endpoint) d = { ...d, ...j } }
    } catch (e) { /* bruk standardstiene */ }
    disco = { t: Date.now(), issuer: iss, d };
    return d;
  }

  // Listen hentes på nytt når den er eldre enn 5 min, eller når kontoen ikke står i den (nylig delt?).
  async function memberOf(sub, email) {
    const e = String(email || '').toLowerCase();
    const find = () => members.list.find(m => (m.sub && m.sub === sub) || (e && String(m.email || '').toLowerCase() === e)) || null;
    const fresh = Date.now() - members.t <= membersTtlMs;
    if (fresh && find()) return find();
    try { members = { t: Date.now(), list: await cloud.members() } } catch (x) { log('Fant ikke medlemslisten i Skjold Cloud: ' + x.message); return fresh ? find() : null }
    return find();
  }

  // Profilbildet som hel adresse (Skjold Cloud gir ofte en sti, /oauth/bilde/<sub>?v=…).
  const picture = p => !p ? '' : /^https?:\/\//i.test(p) ? p : p.startsWith('/') ? trim(cloud.issuer()) + p : '';

  const page = (res, code, title, text, extra = '') => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; img-src https: data:" });
    res.end(`<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Skjold Backup</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#ece8df;font:16px system-ui,-apple-system,sans-serif">
<main style="max-width:420px;padding:28px;text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
<div style="display:flex;align-items:flex-end;gap:4px;height:30px">${[15, 22, 30, 22, 15].map((h, i) => `<span style="width:5px;height:${h}px;border-radius:3px;background:${i === 2 ? '#d9a441' : '#ece8df'}"></span>`).join('')}</div>
<h1 style="font-size:22px;margin:6px 0 0">${esc(title)}</h1><p style="color:#a5a19a;line-height:1.55;margin:0">${text}</p>${extra}</main>`);
  };

  return {
    ready,
    /** Adressen QR-koden skal åpne på telefonen: Skjold-adressen (https) når den finnes. */
    qrBase: () => (cloud && cloud.publicUrl()) || '',
    async handle(req, res, url) {
      const p = url.pathname;
      if (!p.startsWith('/api/auth/skjold/')) return false;
      if (!ready()) return page(res, 503, 'Ikke klar ennå', 'Skjold Backup er ikke koblet til Skjold Cloud. Koble til under Innstillinger → Skjold Cloud, og prøv igjen.'), true;

      if (p === '/api/auth/skjold/start' && req.method === 'GET') {
        const qr = url.searchParams.get('qr'), k = url.searchParams.get('k') || '';
        if (qr && !auth.qrGet(qr, k)) return page(res, 410, 'QR-koden er utløpt', 'Lag en ny kode på skjermen og skann igjen.'), true;
        const base = requestBase(req);
        if (!base) return page(res, 400, 'Ukjent adresse', 'Åpne Skjold Backup med vanlig adresse og prøv igjen.'), true;
        const redirect_uri = await cloud.webRedirect(base);
        const oidc = cloud.oidc(), d = await endpoints();
        const state = b64u(crypto.randomBytes(18)), verifier = b64u(crypto.randomBytes(32));
        // Startet fra Skjold Cloud («Åpne» i Mine tjenester, initiate_login_uri): prøv stille innlogging (prompt=none) først.
        const tp = qr ? { stille: false, til: null } : tredjepartStart(url, trim(oidc.issuer || cloud.issuer()));
        const til = tp.til || url.searchParams.get('til') || '/';
        for (const [s, f] of flows) if (Date.now() - f.at > 15 * 60e3) flows.delete(s);
        while (flows.size >= MAKS_FLYTER) flows.delete(flows.keys().next().value);   // ingen kan fylle minnet
        // Bare når tilbakeadressen er på samme adresse som nettleseren står på, kan informasjonskapselen følge med tilbake.
        let bind = '';
        try { if (new URL(redirect_uri).origin === new URL(base).origin) bind = b64u(crypto.randomBytes(18)) } catch (e) { /* ugyldig */ }
        flows.set(state, { verifier, redirect_uri, bind, back: trygTil(til), qr: qr || '', k, at: Date.now(), stille: tp.stille });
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
        if (!f || Date.now() - f.at > 15 * 60e3 || (f.bind && !likTekst(flytCookie(req), f.bind))) return page(res, 400, 'Innloggingen gikk ut', 'Start innloggingen på nytt.'), true;
        // Stille innlogging uten Skjold-økt: vis vanlig innlogging i stedet.
        if (f.stille && STILLE_FEIL.test(url.searchParams.get('error') || '')) {
          res.writeHead(302, { Location: '/api/auth/skjold/start?passkey=1&til=' + encodeURIComponent(f.back), 'Cache-Control': 'no-store' });
          return res.end(), true;
        }
        if (url.searchParams.get('error')) return page(res, 403, 'Innloggingen ble avbrutt', 'Skjold Cloud ga ikke tilgang.'), true;
        let u, idt = {};
        try {
          const oidc = cloud.oidc(), d = await endpoints();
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
          return page(res, 502, 'Innloggingen feilet', 'Fikk ikke svar fra Skjold Cloud. Prøv igjen.'), true;
        }
        const m = await memberOf(u.sub, u.email);
        if (!m) {
          log('Avviste innlogging med Skjold: ' + (u.email || u.sub) + ' har ikke tilgang');
          return page(res, 403, 'Ingen tilgang', 'Kontoen din har ikke tilgang til denne Skjold Backup. Be eieren dele den med deg i Skjold Cloud.'), true;
        }
        // sid fra id_token til felles utlogging; familiefeltene (barn, grenser) fra Skjold Cloud lagres med økten.
        const fam = skjoldClaims({ ...idt, ...u });
        const meta = { via: 'skjold', sub: u.sub, email: u.email || m.email || '', name: u.name || m.name || '', picture: picture(u.picture || m.picture), role: m.role || '',
          ...(typeof idt.sid === 'string' && idt.sid ? { sid: idt.sid.slice(0, 200) } : {}), ...(fam.barn ? { barn: true, grenser: fam.grenser } : {}) };

        if (f.qr) {
          // Telefonen: be om en bekreftelse før skjermen logges inn, så ingen kan lure deg til å godkjenne en fremmed skjerm.
          const x = auth.qrGet(f.qr, f.k);
          if (!x || x.status !== 'pending') return page(res, 410, 'QR-koden er utløpt', 'Lag en ny kode på skjermen og skann igjen.'), true;
          x.confirm = b64u(crypto.randomBytes(18)); x.pendingMeta = meta;
          const hvor = [x.ip && 'fra ' + x.ip, /iPhone|iPad|Mac|Android|Windows|Linux/.exec(x.ua || '')?.[0]].filter(Boolean).join(' · ');
          return page(res, 200, 'Logg inn på skjermen?', `Du er logget inn som <b style="color:#ece8df">${esc(meta.email || meta.name)}</b>. Godkjenn bare hvis du selv står ved skjermen som viser QR-koden${hvor ? ` (${esc(hvor)})` : ''}.`,
            `<form method="post" action="/api/auth/skjold/qr-godkjenn" style="display:flex;flex-direction:column;gap:10px;width:100%;margin-top:8px">
<input type="hidden" name="id" value="${esc(f.qr)}"><input type="hidden" name="k" value="${esc(f.k)}"><input type="hidden" name="c" value="${esc(x.confirm)}">
<button style="height:50px;border:0;border-radius:999px;background:#f0c46a;color:#16130c;font:600 16px system-ui">Godkjenn innloggingen</button></form>`), true;
        }

        if (!cfg.auth) {
          // Førstegangsoppsett med Skjold: ferdig uten passord. Passordet kan settes senere under Innstillinger.
          cfg.auth = { skjold: { sub: meta.sub, email: meta.email }, created: Date.now() }; saveCfg();
          log('Oppsettet er gjort med Skjold-kontoen ' + (meta.email || meta.sub) + ' (uten passord)');
        }
        auth.startSession(res, meta, f.redirect_uri.startsWith('https://'));
        log('Innlogget med Skjold: ' + (meta.email || meta.sub));
        // Informasjonskapselen er SameSite=Strict. En vanlig 302 herfra hører til navigasjonen fra Skjold Cloud, så
        // nettleseren ville ikke sendt den med. En liten side som går videre selv, er en ny navigasjon fra Backup.
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Refresh: '0; url=' + f.back });
        return res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${esc(f.back)}"><title>Skjold Backup</title><body style="background:#0b0b0c"><a href="${esc(f.back)}" style="color:#f0c46a;font:15px system-ui">Fortsett</a>`), true;
      }

      if (p === '/api/auth/skjold/qr-godkjenn' && req.method === 'POST') {
        const raw = await new Promise(r => { let b = ''; req.on('data', d => { b += d; if (b.length > 4000) req.destroy() }); req.on('end', () => r(b)) });
        const f = new URLSearchParams(raw), x = auth.qrGet(f.get('id'), f.get('k') || '');
        const c = String(f.get('c') || '');
        if (!x || x.status !== 'pending' || !x.confirm || c.length !== x.confirm.length || !crypto.timingSafeEqual(Buffer.from(c), Buffer.from(x.confirm)))
          return page(res, 410, 'QR-koden er utløpt', 'Lag en ny kode på skjermen og skann igjen.'), true;
        x.status = 'approved'; x.user = x.pendingMeta.email || x.pendingMeta.name; x.meta = x.pendingMeta; delete x.confirm;
        return page(res, 200, 'Godkjent', 'Skjermen logger inn nå. Du kan lukke denne siden.'), true;
      }
      return false;
    },
  };
};
