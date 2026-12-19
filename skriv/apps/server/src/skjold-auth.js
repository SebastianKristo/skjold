// «Logg inn med Skjold» (OIDC med PKCE S256, state og nonce) og synk av medlemmer fra Skjold Cloud.
// OIDC-klienten kommer fra koblingssvaret (cloud.oidc()). Hemmeligheter skrives aldri til logg eller klient.
import { createHash, createPublicKey, randomBytes, randomUUID, verify as cryptoVerify } from 'node:crypto';
import { CALLBACK } from './cloud.js';

const HOUR = 36e5;
const STATE_MS = 10 * 60 * 1000;
const SCOPE = 'openid profile email';
const b64url = buf => Buffer.from(buf).toString('base64url');
const rand = () => b64url(randomBytes(32));
const trim = u => String(u || '').replace(/\/+$/, '');
const lower = e => String(e || '').trim().toLowerCase();

// Feil med tekst brukeren kan lese.
class SkjoldError extends Error {}
const fail = m => { throw new SkjoldError(m) };

// Sjekker signaturen på id_token mot nøklene til utstederen (RS256, ES256 eller EdDSA).
export function verifyJwt(token, jwks) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) fail('Ugyldig svar fra Skjold (id_token).');
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url'));
  } catch { fail('Ugyldig svar fra Skjold (id_token).') }
  const keys = (jwks && jwks.keys) || [];
  const jwk = keys.find(k => (!header.kid || k.kid === header.kid) && (!k.use || k.use === 'sig'));
  if (!jwk) fail('Fant ikke nøkkelen som id_token er signert med.');
  const data = Buffer.from(parts[0] + '.' + parts[1]), sig = Buffer.from(parts[2], 'base64url');
  let key;
  try { key = createPublicKey({ key: jwk, format: 'jwk' }) } catch { fail('Nøkkelen fra Skjold kan ikke brukes.') }
  let ok = false;
  if (header.alg === 'RS256') ok = cryptoVerify('sha256', data, key, sig);
  else if (header.alg === 'ES256') ok = cryptoVerify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig);
  else if (header.alg === 'EdDSA') ok = cryptoVerify(null, data, key, sig);
  else fail('Skjold brukte en signatur Skriv ikke støtter (' + header.alg + ').');
  if (!ok) fail('Signaturen på id_token stemmer ikke.');
  return claims;
}

export function createSkjoldAuth({ db, cloud, fetchImpl = fetch, log = () => {}, syncMs = HOUR }) {
  const pending = new Map(); // state → { verifier, nonce, redirectUri, mode, userId, base, at }
  const disco = new Map(); // utsteder → { at, conf, jwks }
  let timer = null, lastSync = 0, syncing = null;

  const getJson = async (url, opts = {}) => {
    let r;
    try { r = await fetchImpl(url, { ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(15000) }) }
    catch (e) { fail('Fikk ikke kontakt med Skjold: ' + e.message) }
    let data = {};
    try { data = await r.json() } catch { /* tomt svar */ }
    return { status: r.status, data: data || {} };
  };

  // Oppdagelse (.well-known) og nøkler. Lagres i en time.
  async function discover(issuer) {
    const c = disco.get(issuer);
    if (c && Date.now() - c.at < HOUR) return c;
    const r = await getJson(issuer + '/.well-known/openid-configuration');
    if (r.status !== 200 || !r.data.authorization_endpoint || !r.data.token_endpoint) fail('Skjold svarte ikke med OIDC-oppsettet (HTTP ' + r.status + ').');
    const k = r.data.jwks_uri ? await getJson(r.data.jwks_uri) : { status: 0, data: {} };
    const v = { at: Date.now(), conf: r.data, jwks: k.status === 200 ? k.data : { keys: [] } };
    disco.set(issuer, v);
    return v;
  }

  const enabled = () => !!cloud.oidc();

  // Velger tilbakekallsadressen som hører til adressen brukeren kom fra, så økten havner på samme sted.
  function redirectFor(origin) {
    const bases = cloud.redirectBases();
    const o = trim(origin);
    const base = bases.includes(o) ? o : cloud.linkUrl() || bases[0] || o;
    return { base, redirectUri: base + CALLBACK };
  }

  // Lager adressen til Skjold sin innloggingsside. mode = 'login' eller 'link' (koble til en lokal konto).
  // returnTo: relativ adresse å gå til etterpå (f.eks. /?doc=… fra en snarvei i Skjold Drive).
  // passkey: be om den universelle Skjold-passkeyen (login_hint=passkey). OIDC-klienten kommer alltid fra koblingen
  // til Skjold Cloud, så hintet går bare dit. Ikke ved mode=link.
  async function start({ origin, mode = 'login', userId = '', returnTo = '', metode, passkey = false }) {
    const o = cloud.oidc();
    if (!o) fail('Skriv er ikke koblet til Skjold Cloud.');
    const { conf } = await discover(o.issuer);
    for (const [k, v] of pending) if (Date.now() - v.at > STATE_MS) pending.delete(k);
    if (pending.size > 500) pending.delete(pending.keys().next().value);
    const state = rand(), nonce = rand(), verifier = rand();
    const { base, redirectUri } = redirectFor(origin);
    pending.set(state, { verifier, nonce, redirectUri, base, mode, userId, returnTo, at: Date.now() });
    const q = new URLSearchParams({
      response_type: 'code', client_id: o.clientId, redirect_uri: redirectUri, scope: SCOPE, state, nonce,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
      ...(mode === 'login' && ['qr', 'passord', 'reset'].includes(metode) ? { login_hint: metode } : {}),
      ...(passkey && mode === 'login' ? { login_hint: 'passkey' } : {})
    });
    return conf.authorization_endpoint + (conf.authorization_endpoint.includes('?') ? '&' : '?') + q;
  }

  // Bytter koden mot tokens og sjekker id_token. Gir claims: sub, email, name, picture.
  async function exchange(p, code) {
    const o = cloud.oidc();
    if (!o) fail('Skriv er ikke koblet til Skjold Cloud.');
    const { conf, jwks } = await discover(o.issuer);
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: p.redirectUri, code_verifier: p.verifier });
    const headers = { 'content-type': 'application/x-www-form-urlencoded' };
    const methods = conf.token_endpoint_auth_methods_supported;
    if (Array.isArray(methods) && !methods.includes('client_secret_basic') && methods.includes('client_secret_post')) {
      body.set('client_id', o.clientId); body.set('client_secret', o.clientSecret);
    } else headers.authorization = 'Basic ' + Buffer.from(encodeURIComponent(o.clientId) + ':' + encodeURIComponent(o.clientSecret)).toString('base64');
    const r = await getJson(conf.token_endpoint, { method: 'POST', headers, body: body.toString() });
    if (r.status !== 200 || !r.data.id_token) fail('Skjold godtok ikke innloggingen' + (r.data.error ? ' (' + r.data.error + ')' : '') + '.');
    const c = verifyJwt(r.data.id_token, jwks);
    const now = Date.now() / 1000;
    if (trim(c.iss) !== trim(conf.issuer || o.issuer)) fail('id_token er fra feil utsteder.');
    if (!(Array.isArray(c.aud) ? c.aud.includes(o.clientId) : c.aud === o.clientId)) fail('id_token er ikke laget for denne serveren.');
    if (typeof c.exp !== 'number' || c.exp < now - 60) fail('id_token er utløpt.');
    if (c.nonce !== p.nonce) fail('Innloggingen stemmer ikke (nonce). Prøv igjen.');
    if (!c.sub) fail('Skjold sendte ingen bruker-ID.');
    let claims = { sub: String(c.sub), email: c.email, email_verified: c.email_verified, name: c.name, picture: c.picture };
    // Mangler noe i id_token, hentes det fra userinfo.
    if ((!claims.email || !claims.name || claims.picture === undefined) && conf.userinfo_endpoint && r.data.access_token) {
      const u = await getJson(conf.userinfo_endpoint, { headers: { authorization: 'Bearer ' + r.data.access_token } }).catch(() => null);
      if (u && u.status === 200 && String(u.data.sub) === claims.sub)
        claims = { ...claims, email: claims.email || u.data.email, email_verified: claims.email_verified ?? u.data.email_verified, name: claims.name || u.data.name, picture: claims.picture ?? u.data.picture };
    }
    return claims;
  }

  const bySub = sub => db.prepare('SELECT * FROM users WHERE skjold_sub = ?').get(sub);
  const byEmail = email => (email ? db.prepare('SELECT * FROM users WHERE email = ?').get(lower(email)) : null);
  const ownerSub = () => cloud.account()?.sub || '';

  // Navn og bilde fra Skjold. Har brukeren satt eget bilde lokalt etter siste synk, beholdes det
  // til bildet i Skjold endres (ny versjon i adressen).
  function applyProfile(u, m) {
    const pic = typeof m.picture === 'string' ? m.picture : u.skjold_picture;
    const keepLocal = u.avatar_local && pic === u.skjold_picture;
    const name = String(m.name || '').trim().slice(0, 80) || u.name;
    const owner = m.sub === ownerSub() || m.role === 'owner';
    db.prepare('UPDATE users SET skjold_sub = ?, name = ?, skjold_picture = ?, avatar = ?, avatar_local = ?, role = ? WHERE id = ?')
      .run(m.sub, name, pic || '', keepLocal ? u.avatar : pic || '', keepLocal ? 1 : 0, owner ? 'admin' : u.role, u.id);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  }

  // Finner brukeren på skjold_sub, så på e-post. create = lag konto hvis den mangler.
  function upsert(m, { create }) {
    let u = bySub(m.sub);
    if (!u && m.email && m.email_verified !== false) {
      const e = byEmail(m.email);
      if (e && e.skjold_sub && e.skjold_sub !== m.sub) return { error: 'E-postadressen ' + lower(m.email) + ' er allerede koblet til en annen Skjold-konto.' };
      u = e;
    }
    if (!u) {
      if (!create) return { user: null };
      if (!m.email) return { error: 'Skjold-kontoen har ingen e-postadresse.' };
      const owner = m.sub === ownerSub() || m.role === 'owner';
      const id = randomUUID();
      db.prepare('INSERT INTO users (id, email, name, role, pass, created) VALUES (?, ?, ?, ?, NULL, ?)')
        .run(id, lower(m.email), String(m.name || '').trim().slice(0, 80) || lower(m.email).split('@')[0], owner ? 'admin' : 'user', Date.now());
      u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    }
    return { user: applyProfile(u, m) };
  }

  // Medlemssynk: eier og medlemmer får konto (eller får sin konto koblet), med navn og bilde fra Skjold.
  async function syncMembers() {
    if (syncing) return syncing;
    syncing = (async () => {
      if (!cloud.connected()) return { ok: false, count: 0 };
      const r = await cloud.members();
      if (!r.ok) { log({ ok: false, txt: 'Medlemssynk: ' + (r.error || 'HTTP ' + r.status) }); return { ok: false, count: 0 } }
      lastSync = Date.now();
      const list = r.members.filter(m => m && m.sub).map(m => ({ ...m, sub: String(m.sub) }));
      const acc = cloud.account();
      if (acc?.sub && !list.some(m => m.sub === acc.sub)) list.push({ ...acc, role: 'owner' });
      let n = 0;
      for (const m of list) {
        const res = upsert(m, { create: true });
        if (res.error) log({ ok: false, txt: 'Medlemssynk: ' + res.error });
        else n++;
      }
      return { ok: true, count: n, subs: new Set(list.map(m => m.sub)) };
    })().finally(() => { syncing = null });
    return syncing;
  }

  // Tilbakekallet fra Skjold. Gir { user, via } eller kaster SkjoldError.
  async function callback({ code, state, error, currentUserId = '' }) {
    const p = state && pending.get(state);
    if (state) pending.delete(state);
    if (error) fail(error === 'access_denied' ? 'Innloggingen ble avbrutt.' : 'Skjold avviste innloggingen (' + error + ').');
    if (!p || Date.now() - p.at > STATE_MS) fail('Innloggingen er utløpt eller ugyldig. Prøv igjen.');
    if (!code) fail('Skjold sendte ingen kode.');
    const m = await exchange(p, code);

    if (p.mode === 'link') {
      // Koble Skjold til den lokale kontoen som startet flyten.
      const uid = p.userId;
      if (!uid || (currentUserId && currentUserId !== uid)) fail('Logg inn på nytt og prøv igjen.');
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
      if (!u) fail('Fant ikke kontoen.');
      const other = bySub(m.sub);
      if (other && other.id !== u.id) fail('Denne Skjold-kontoen er allerede koblet til en annen bruker.');
      if (u.skjold_sub && u.skjold_sub !== m.sub) fail('Kontoen er allerede koblet til en annen Skjold-konto.');
      log({ ok: true, txt: 'Skjold-konto koblet til ' + u.email + '.' });
      return { user: applyProfile(u, m), base: p.base, linked: true };
    }

    // Innlogging: finnes kontoen (på sub eller e-post), kobles den. Ellers må brukeren være eier eller medlem.
    let res = upsert(m, { create: false });
    if (res.error) fail(res.error);
    if (!res.user) {
      let member = m.sub === ownerSub();
      if (!member) {
        const s = await syncMembers();
        member = !!s.subs?.has(m.sub);
        res = upsert(m, { create: false });
        if (res.error) fail(res.error);
      }
      if (!res.user && member) res = upsert(m, { create: true });
      if (res.error) fail(res.error);
      if (!res.user) fail('Skjold-kontoen din har ikke tilgang til denne serveren. Be eieren legge deg til i Skjold Cloud.');
    }
    return { user: res.user, base: p.base, linked: false, returnTo: p.returnTo || '' };
  }

  return {
    enabled,
    start,
    callback,
    syncMembers,
    lastSync: () => lastSync,
    // Ved oppstart og hver time.
    startTimer() {
      if (timer) return;
      if (cloud.connected()) syncMembers().catch(() => {});
      timer = setInterval(() => { if (cloud.connected()) syncMembers().catch(() => {}) }, syncMs);
      timer.unref?.();
    },
    stop() { clearInterval(timer); timer = null },
    SkjoldError
  };
}

export { SkjoldError };
