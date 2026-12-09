// «Logg inn med Skjold» for Skjold-adressen (https://stack.skjold-lab.com) og hjemmenettet.
// Stack har ingen egen innlogging. Alt som kommer via tunnelen fra Skjold Cloud (Cloudflare setter Cf-Connecting-Ip)
// krever innlogging med Skjold-kontoen, og bare eieren og dem eieren har delt Stack med i Skjold Cloud slipper inn.
// På hjemmenettet er Stack åpen som før (uten innlogging er du eieren), men alle med en Skjold-konto kan logge inn
// der og få sine egne sider (brukere.js). Eieren kan kreve innlogging også der (krevLan).
// Adressen på hjemmenettet (http://192.168.1.20:7575) meldes til Skjold Cloud første gang noen logger inn fra den.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { tryggSti } = require('./kryss');
/** Lik signatur, sammenlignet i konstant tid (ulik lengde er bare feil). */
const likSignatur = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y) };

const CALLBACK = '/api/auth/skjold/callback';
const COOKIE = 'skjold_stack';
const DAYS = 30;
const b64u = b => Buffer.from(b).toString('base64url');

function createLogin({ dataDir, cloud, fetchImpl = fetch, log = () => {}, membersTtlMs = 5 * 60000, krevLan = () => false } = {}) {
  const FILE = path.join(dataDir, 'login.json');
  let st = {};
  try { st = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {} } catch (e) { /* ny */ }
  if (!st.secret) { st.secret = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(FILE, JSON.stringify(st), { mode: 0o600 }) }
  const sign = s => crypto.createHmac('sha256', st.secret).update(s).digest('base64url');
  let members = { t: 0, list: [] };

  const dek = (v) => { try { return decodeURIComponent(v) } catch (e) { return '' } };
  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, dek(v.join('='))]));
  // Kom forespørselen via tunnelen? cloudflared setter disse; på hjemmenettet mangler de.
  const viaTunnel = req => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const https = req => viaTunnel(req) || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted);
  const sikker = req => (https(req) ? '; Secure' : '');
  // Adressen Stack ble åpnet med på hjemmenettet, bare når den er privat (ellers kunne Host-feltet sendt koden et annet sted).
  function lokalOpphav(req) {
    const host = String(req.headers.host || '').trim().toLowerCase();
    if (!/^[a-z0-9.\-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/.test(host)) return '';
    const h = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    const ok = h === 'localhost' || h === '::1' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
      || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || /\.(local|lan|home\.arpa|internal)$/.test(h) || !h.includes('.');
    return ok ? (https(req) ? 'https://' : 'http://') + host : '';
  }

  function session(req) {
    const v = cookies(req)[COOKIE];
    if (!v) return null;
    const [data, mac] = v.split('.');
    if (!data || !mac || !likSignatur(mac, sign(data))) return null;
    let s; try { s = JSON.parse(Buffer.from(data, 'base64url').toString()) } catch (e) { return null }
    return s && s.exp > Date.now() && s.sid === cloud.serverId() ? s : null;
  }

  async function allowed(sub, email) {
    if (Date.now() - members.t > membersTtlMs) {
      try { members = { t: Date.now(), list: await cloud.members() } } catch (e) { log('Fant ikke brukerlisten i Skjold Cloud: ' + e.message) }
    }
    const e = String(email || '').toLowerCase();
    return members.list.some(m => (m.sub && m.sub === sub) || (e && String(m.email || '').toLowerCase() === e));
  }

  const page = (res, code, title, text) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#ece8df;font:16px system-ui,sans-serif">
<main style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:22px">${title}</h1><p style="color:#a5a19a">${text}</p>
<p><a href="/api/auth/skjold/start" style="color:#f0c46a">Prøv igjen</a></p></main>`);
  };

  // Gir true når forespørselen er tatt hånd om (innlogging, omdirigering eller avvisning).
  async function handle(req, res, url) {
    const p = url.pathname, oidc = cloud.oidc(), tunnel = viaTunnel(req);
    if (p === '/api/auth/skjold/logout') {
      res.writeHead(302, { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly${sikker(req)}; SameSite=Lax` });
      return res.end(), true;
    }
    if (p === '/api/health') return false;
    const innlogging = p === '/api/auth/skjold/start' || p === CALLBACK;
    // Hjemmenettet: åpen som før, men innloggingen virker (og eieren kan kreve den).
    if (!tunnel && !innlogging && (!krevLan() || !oidc || session(req))) return false;
    const base = tunnel ? cloud.publicUrl() : lokalOpphav(req);
    if (!oidc || !base) {
      if (!tunnel && !oidc) return page(res, 503, 'Skjold Stack', 'Stack er ikke koblet til Skjold Cloud ennå. Koble den til under Innstillinger → Skjold Cloud først.'), true;
      if (!tunnel) return page(res, 400, 'Skjold Stack', 'Innlogging virker bare fra en adresse på hjemmenettet (for eksempel http://192.168.1.20:7575) eller fra Skjold-adressen.'), true;
      return page(res, 503, 'Skjold Stack', 'Innlogging med Skjold er ikke klar ennå. Stack kobler seg til Skjold Cloud på nytt – prøv igjen om et minutt.'), true;
    }

    if (p === '/api/auth/skjold/start') {
      const state = b64u(crypto.randomBytes(18)), verifier = b64u(crypto.randomBytes(32));
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      // Bare en sti her etter innloggingen («//vert» ville sendt brukeren til en annen side).
      const back = tryggSti(url.searchParams.get('til') || '/');
      const ru = base + CALLBACK;
      // Ny adresse på hjemmenettet: Skjold Cloud må kjenne den før innloggingen kan sende deg tilbake hit.
      if (!tunnel && !(await cloud.leggTilAdresse(base))) return page(res, 502, 'Skjold Stack', 'Fikk ikke meldt adressen ' + base + ' til Skjold Cloud. Prøv igjen om litt.'), true;
      // passkey=1: be om den universelle Skjold-passkeyen (login_hint=passkey). OIDC-klienten kommer alltid fra koblingen
      // til Skjold Cloud, så hintet går bare dit.
      const passkey = url.searchParams.get('passkey') === '1';
      const q = new URLSearchParams({ response_type: 'code', client_id: oidc.client_id, redirect_uri: ru, scope: 'openid profile email', state, code_challenge: challenge, code_challenge_method: 'S256', ...(passkey ? { login_hint: 'passkey' } : {}) });
      const tmp = b64u(JSON.stringify({ state, verifier, back, ru }));
      res.writeHead(302, { Location: oidc.issuer.replace(/\/+$/, '') + '/oauth/authorize?' + q, 'Set-Cookie': `${COOKIE}_flyt=${tmp}.${sign(tmp)}; Path=/api/auth/skjold; Max-Age=600; HttpOnly${sikker(req)}; SameSite=Lax`, 'Cache-Control': 'no-store' });
      return res.end(), true;
    }
    if (p === CALLBACK) {
      const raw = cookies(req)[COOKIE + '_flyt'] || '', [data, mac] = raw.split('.');
      let flyt = null;
      if (data && mac && likSignatur(mac, sign(data))) { try { flyt = JSON.parse(Buffer.from(data, 'base64url').toString()) } catch (e) { /* ugyldig */ } }
      if (!flyt || flyt.state !== url.searchParams.get('state')) return page(res, 400, 'Innloggingen gikk ut', 'Start innloggingen på nytt.'), true;
      if (url.searchParams.get('error')) return page(res, 403, 'Innloggingen ble avbrutt', 'Skjold Cloud ga ikke tilgang.'), true;
      try {
        const iss = oidc.issuer.replace(/\/+$/, '');
        const tr = await fetchImpl(iss + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, signal: AbortSignal.timeout(15000),
          body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: flyt.ru || base + CALLBACK, client_id: oidc.client_id, client_secret: oidc.client_secret, code_verifier: flyt.verifier }) });
        const tok = await tr.json().catch(() => ({}));
        if (!tr.ok || !tok.access_token) throw new Error('token: ' + (tok.error || tr.status));
        const ur = await fetchImpl(iss + '/oauth/userinfo', { headers: { authorization: 'Bearer ' + tok.access_token, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
        const u = await ur.json().catch(() => ({}));
        if (!ur.ok || !u.sub) throw new Error('userinfo: ' + ur.status);
        // Via tunnelen bare medlemmer; på hjemmenettet alle med en Skjold-konto (de får sine egne sider).
        if (tunnel && !(await allowed(u.sub, u.email))) {
          members.t = 0;   // nylig delt? hent listen på nytt neste gang
          return page(res, 403, 'Ingen tilgang', 'Kontoen din har ikke tilgang til denne Skjold Stack. Be eieren dele den med deg i Skjold Cloud.'), true;
        }
        const s = b64u(JSON.stringify({ sub: u.sub, email: u.email || '', name: u.name || '', picture: /^https:\/\//.test(u.picture || '') ? String(u.picture).slice(0, 300) : '', sid: cloud.serverId(), exp: Date.now() + DAYS * 864e5 }));
        res.writeHead(302, { Location: tryggSti(flyt.back), 'Cache-Control': 'no-store', 'Set-Cookie': [
          `${COOKIE}=${s}.${sign(s)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly${sikker(req)}; SameSite=Lax`,
          `${COOKIE}_flyt=; Path=/api/auth/skjold; Max-Age=0; HttpOnly${sikker(req)}; SameSite=Lax`] });
        log('Innlogget med Skjold: ' + (u.email || u.sub));
        return res.end(), true;
      } catch (e) {
        log('Innlogging med Skjold feilet: ' + e.message);
        return page(res, 502, 'Innloggingen feilet', 'Fikk ikke svar fra Skjold Cloud.'), true;
      }
    }
    if (session(req)) return false;
    // Ikke innlogget: sider sendes til innloggingen, API-kall får 401.
    if (req.method === 'GET' && !p.startsWith('/api/')) {
      res.writeHead(302, { Location: '/api/auth/skjold/start?passkey=1&til=' + encodeURIComponent(p + url.search), 'Cache-Control': 'no-store' });
      return res.end(), true;
    }
    res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ error: 'Logg inn med Skjold' })), true;
  }
  handle.session = session;
  handle.viaTunnel = viaTunnel;
  return handle;
}

module.exports = { createLogin, CALLBACK, COOKIE };
