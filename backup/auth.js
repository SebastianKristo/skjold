// Skjold Backup · innlogging: passord, tofaktor (TOTP), passkeys og QR-kode (godkjent i Skjold Musikk-appen eller
// med Skjold-kontoen). «Logg inn med Skjold» ligger i skjold-login.js og bruker startSession og QR-oppføringene her.
// Ingen avhengigheter: TOTP, CBOR/COSE og signaturer gjøres med Node sin egen crypto.
'use strict';
const crypto = require('crypto');

module.exports = function auth(ctx) {
  const { cfg, saveCfg, sessions, hash, log } = ctx;
  const sessionInfo = ctx.sessionInfo || new Map();   // økt → { via: 'passord'|'passkey'|'qr'|'skjold', name, email, picture }

  // ── økter ──────────────────────────────────────────────────────────────────
  // Secure når siden er åpnet over https (Skjold-adressen eller tailscale serve), ellers virker det ikke på http://ip:8090.
  function startSession(res, meta = { via: 'passord' }, secure = false) {
    const tok = crypto.randomBytes(24).toString('hex'); sessions.set(tok, Date.now() + 30 * 864e5); sessionInfo.set(tok, meta);
    res.setHeader('Set-Cookie', `bsid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 86400}${secure ? '; Secure' : ''}`);
  }
  const isHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted) || viaTunnel(req);
  // Kom forespørselen via tunnelen fra Skjold Cloud? cloudflared setter disse; på hjemmenettet mangler de.
  const viaTunnel = req => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const hasPassword = () => !!(cfg.auth && cfg.auth.hash && cfg.auth.salt);
  const passwordOk = pw => !!(hasPassword() && pw && crypto.timingSafeEqual(Buffer.from(hash(pw, cfg.auth.salt), 'hex'), Buffer.from(cfg.auth.hash, 'hex')));

  // ── TOTP (RFC 6238) ────────────────────────────────────────────────────────
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const b32enc = buf => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out };
  const b32dec = s => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0') } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out) };
  function totp(secret, step) {
    const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
    const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest(), o = h[19] & 15;
    return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
  }
  /** Godtar forrige/neste 30 s; samme kode kan ikke brukes to ganger. */
  function checkTotp(code) {
    const t = cfg.auth && cfg.auth.totp; if (!t) return true;
    const c = String(code || '').replace(/\D/g, ''); if (c.length !== 6) return false;
    const now = Math.floor(Date.now() / 30000);
    for (const s of [now - 1, now, now + 1]) if (s > (t.last || 0) && totp(t.secret, s) === c) { t.last = s; saveCfg(); return true }
    return false;
  }

  // ── QR-innlogging med Skjold Musikk-appen ───────────────────────────────────
  // Nettleseren viser en QR-kode (skjoldklang://qr-login?app=hytte&server=…&id=…&k=…). Appen godkjenner med
  // innloggingen sin i Skjold Musikk; Skjold Backup sjekker den mot Skjold Musikk på dette stedet (må være admin).
  const qr = new Map(); // id → { k, at, status, user }
  const skjoldMain = () => {
    // For hånd (Innstillinger → Avansert), ellers adressen Backup fant via Skjold Cloud (tjenester.js).
    const u = (cfg.skjold && (cfg.skjold.mainUrl || cfg.skjold.url)) || (ctx.musikkUrl && ctx.musikkUrl()); if (!u) return null;
    try { const x = new URL(u); if (!cfg.skjold.mainUrl && x.port === '4748') x.port = '4747'; return x.origin } catch (e) { return null }
  };

  // ── passkeys (WebAuthn, ES256/RS256) ───────────────────────────────────────
  const b64u = b => Buffer.from(b).toString('base64url');
  const likt = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && crypto.timingSafeEqual(a, b) };
  function cbor(buf) { // nok CBOR til attestationObject og COSE-nøkler
    let i = 0;
    const len = ai => ai < 24 ? ai : ai === 24 ? buf[i++] : ai === 25 ? (i += 2, buf.readUInt16BE(i - 2)) : ai === 26 ? (i += 4, buf.readUInt32BE(i - 4)) : (() => { throw new Error('CBOR: for lang') })();
    function item() {
      const b = buf[i++], mt = b >> 5, ai = b & 31;
      if (mt === 0) return len(ai);
      if (mt === 1) return -1 - len(ai);
      if (mt === 2) { const n = len(ai); const v = buf.subarray(i, i + n); i += n; return v }
      if (mt === 3) { const n = len(ai); const v = buf.toString('utf8', i, i + n); i += n; return v }
      if (mt === 4) { const n = len(ai), a = []; for (let k = 0; k < n; k++) a.push(item()); return a }
      if (mt === 5) { const n = len(ai), m = new Map(); for (let k = 0; k < n; k++) { const key = item(); m.set(key, item()) } return m }
      if (mt === 7) return ai === 20 ? false : ai === 21 ? true : null;
      throw new Error('CBOR: ukjent type ' + mt);
    }
    const v = item(); return { value: v, end: i };
  }
  function coseToKey(cose) {
    const kty = cose.get(1), alg = cose.get(3);
    if (kty === 2) return { alg, key: crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64u(cose.get(-2)), y: b64u(cose.get(-3)) } }) };
    if (kty === 3) return { alg, key: crypto.createPublicKey({ format: 'jwk', key: { kty: 'RSA', n: b64u(cose.get(-1)), e: b64u(cose.get(-2)) } }) };
    throw new Error('Ukjent nøkkeltype');
  }
  function parseAuthData(ad) {
    const r = { rpIdHash: ad.subarray(0, 32), flags: ad[32], counter: ad.readUInt32BE(33) };
    if (r.flags & 0x40) { const l = ad.readUInt16BE(53); r.credId = ad.subarray(55, 55 + l); r.cose = cbor(ad.subarray(55 + l)).value }
    return r;
  }
  const rpOf = req => {
    const origin = String(req.headers.origin || ''); let host = '';
    try { host = new URL(origin).hostname } catch (e) {}
    if (!host) throw new Error('Passkeys virker bare i nettleseren');
    if (!origin.startsWith('https://') && host !== 'localhost') throw new Error('Passkeys krever https (se Innstillinger → Passkeys)');
    return { rpId: host, origin };
  };
  const challenges = new Map(); // nøkkel → { c, at }
  const takeChallenge = k => { const x = challenges.get(k); challenges.delete(k); return x && Date.now() - x.at < 5 * 60e3 ? x.c : null };
  function checkClient(clientDataB64, type, challenge, origin) {
    const cd = JSON.parse(Buffer.from(clientDataB64, 'base64url').toString());
    if (cd.type !== type) throw new Error('Feil type');
    if (cd.challenge !== challenge) throw new Error('Utløpt eller feil utfordring');
    if (cd.origin !== origin) throw new Error('Feil adresse');
  }

  // Utfordring for å logge inn eller bekrefte med passkey.
  function passkeyOptions(req) {
    const rp = rpOf(req);
    for (const [k, x] of challenges) if (Date.now() - x.at > 5 * 60e3) challenges.delete(k);
    const flow = crypto.randomBytes(9).toString('base64url'), c = crypto.randomBytes(32).toString('base64url');
    challenges.set('auth:' + flow, { c, at: Date.now() });
    return { flow, options: { challenge: c, rpId: rp.rpId, timeout: 60000, userVerification: 'preferred', allowCredentials: [] } };
  }
  // Sjekker et passkey-svar (innlogging og ekstra bekreftelse). Gir passkeyen, eller kaster med en norsk feilmelding.
  async function verifyPasskey(req, flow, r = {}) {
    const rp = rpOf(req), c = takeChallenge('auth:' + flow); r = r || {};
    if (!c) throw Object.assign(new Error('Innloggingen gikk ut på tid. Prøv igjen.'), { status: 400 });
    const pk = ((cfg.auth && cfg.auth.passkeys) || []).find(x => x.id === r.id);
    if (!pk) throw new Error('Ukjent passkey. Legg den til under Innstillinger først.');
    try {
      checkClient(r.clientDataJSON, 'webauthn.get', c, rp.origin);
      const ad = Buffer.from(r.authenticatorData, 'base64url'), a = parseAuthData(ad);
      if (!a.rpIdHash.equals(crypto.createHash('sha256').update(rp.rpId).digest())) throw new Error('Feil domene');
      if (!(a.flags & 1)) throw new Error('Ikke bekreftet av brukeren');
      const data = Buffer.concat([ad, crypto.createHash('sha256').update(Buffer.from(r.clientDataJSON, 'base64url')).digest()]);
      const key = crypto.createPublicKey(pk.pem);
      if (!crypto.verify('sha256', data, key, Buffer.from(r.signature, 'base64url'))) throw new Error('Feil signatur');
      if (a.counter && pk.counter && a.counter <= pk.counter) throw new Error('Passkeyen ser kopiert ut');
      pk.counter = a.counter; pk.used = Date.now(); saveCfg();
    } catch (e) { throw new Error('Passkey ble ikke godtatt: ' + e.message) }
    return pk;
  }

  // ── Bremse for gjetting: 10 feil fra samme adresse på 15 min gir pause, 50 feil totalt låser alle i 15 min ──
  const forsøk = new Map(); let totalt = { n: 0, at: 0 };
  const ipOf = req => String((viaTunnel(req) && req.headers['cf-connecting-ip']) || (req.socket && req.socket.remoteAddress) || '');
  function låst(req) {
    const now = Date.now(), x = forsøk.get(ipOf(req));
    if (now - totalt.at > 15 * 60e3) totalt = { n: 0, at: now };
    return (x && now - x.at < 15 * 60e3 && x.n >= 10) || totalt.n >= 50;
  }
  function feil(req) {
    const now = Date.now(), k = ipOf(req), x = forsøk.get(k);
    forsøk.set(k, x && now - x.at < 15 * 60e3 ? { n: x.n + 1, at: x.at } : { n: 1, at: now }); totalt.n++;
    if (forsøk.size > 5000) forsøk.clear();
  }

  return {
    startSession, viaTunnel, isHttps, hasPassword, passwordOk, passkeyOptions, verifyPasskey,
    /** QR-oppføringen hvis id og k stemmer og den ikke er utløpt (brukes av «Logg inn med Skjold» på telefonen). */
    qrGet(id, k) { const x = qr.get(String(id || '')); return x && likt(x.k, k) && Date.now() - x.at < 5 * 60e3 ? x : null },
    canQrSkjold: () => !!(ctx.skjoldReady && ctx.skjoldReady()),
    has2fa: () => !!(cfg.auth && cfg.auth.totp),
    hasPasskeys: () => !!(cfg.auth && (cfg.auth.passkeys || []).length),
    canQr: () => !!skjoldMain() || !!(ctx.skjoldReady && ctx.skjoldReady()),
    canQrMusikk: () => !!skjoldMain(),
    settings: () => ({ twoFactor: !!(cfg.auth && cfg.auth.totp), passkeys: ((cfg.auth && cfg.auth.passkeys) || []).map(p => ({ id: p.id, name: p.name, created: p.created, used: p.used || null })), qr: !!skjoldMain(), skjoldMain: skjoldMain() }),

    /** Ruter som virker uten innlogging. */
    async publicRoute(p, req, res, json, body) {
      if (p === '/api/login' && req.method === 'POST') {
        const b = await body(req); if (!b.password || b.password.length < 6) return json(res, 400, { error: 'Minst 6 tegn' }), true;
        if (låst(req)) return json(res, 429, { error: 'For mange forsøk. Vent 15 minutter og prøv igjen.' }), true;
        // Førstegangsoppsett over Skjold-adressen: hvem som helst på nettet kunne ellers valgt passordet. Der må det gjøres med Skjold.
        if (!cfg.auth && viaTunnel(req)) return json(res, 403, { error: 'Velg passordet på hjemmenettet, eller logg inn med Skjold.' }), true;
        if (cfg.auth && !hasPassword()) return json(res, 400, { error: 'Det er ikke satt noe passord. Logg inn med Skjold, eller sett et passord under Innstillinger.' }), true;
        if (!cfg.auth) { const salt = crypto.randomBytes(16).toString('hex'); cfg.auth = { salt, hash: hash(b.password, salt) }; saveCfg() }
        else if (!passwordOk(b.password)) { feil(req); return json(res, 401, { error: 'Feil passord' }), true }
        if (cfg.auth.totp && !b.code) return json(res, 401, { need2fa: true, error: 'Skriv inn koden fra autentiseringsappen' }), true;
        if (!checkTotp(b.code)) { feil(req); return json(res, 401, { need2fa: true, error: 'Feil kode' }), true }
        startSession(res, { via: 'passord' }, isHttps(req)); return json(res, 200, { ok: true }), true;
      }
      // QR: nettleseren starter og venter
      if (p === '/api/qr/start' && req.method === 'POST') {
        // mode: 'skjold' (godkjenn med Skjold-kontoen på telefonen) eller 'musikk' (godkjenn i Skjold Musikk-appen, som før)
        const b = await body(req), sk = ctx.skjoldReady && ctx.skjoldReady();
        const mode = b.mode === 'musikk' || !sk ? 'musikk' : 'skjold';
        if (mode === 'musikk' && !skjoldMain()) return json(res, 400, { error: 'Koble Skjold Backup til Skjold Musikk eller Skjold Cloud først (Innstillinger)' }), true;
        for (const [id, x] of qr) if (Date.now() - x.at > 5 * 60e3) qr.delete(id);
        const id = crypto.randomBytes(9).toString('base64url'), k = crypto.randomBytes(18).toString('base64url');
        const origin = String(req.headers.origin || `http://${req.headers.host}`);
        qr.set(id, { k, at: Date.now(), status: 'pending', mode, ip: String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || ''), ua: String(req.headers['user-agent'] || '').slice(0, 200) });
        // Skjold-kontoen: QR-koden åpner Skjold-adressen (https) på telefonen, eller adressen skjermen bruker når den mangler.
        const link = mode === 'skjold'
          ? `${(ctx.qrBase && ctx.qrBase()) || origin}/api/auth/skjold/start?${new URLSearchParams({ qr: id, k })}`
          : `skjoldklang://qr-login?${new URLSearchParams({ app: 'hytte', server: origin, id, k })}`;
        return json(res, 200, { id, k, link, mode, expiresInSec: 300, musikk: !!skjoldMain(), skjold: !!sk }), true;
      }
      let m;
      if ((m = /^\/api\/qr\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
        const x = qr.get(m[1]), k = new URL(req.url, 'http://x').searchParams.get('k');
        if (!x || !likt(x.k, k) || Date.now() - x.at > 5 * 60e3) return json(res, 200, { status: 'expired' }), true;
        if (x.status === 'approved') { qr.delete(m[1]); startSession(res, x.meta || { via: 'qr', name: x.user }, isHttps(req)); log('hytte', `logget inn med QR-kode (${x.user})`, 'ok') }
        return json(res, 200, { status: x.status }), true;
      }
      // QR: appen godkjenner (med Skjold Musikk-innloggingen sin)
      if ((m = /^\/api\/qr\/([\w-]+)\/approve$/.exec(p)) && req.method === 'POST') {
        const b = await body(req), x = qr.get(m[1]), main = skjoldMain();
        if (!x || !likt(x.k, b.k) || Date.now() - x.at > 5 * 60e3) return json(res, 410, { error: 'QR-koden er utløpt. Last inn siden på nytt.' }), true;
        if (!main) return json(res, 400, { error: 'Skjold Backup er ikke koblet til Skjold Musikk' }), true;
        try {
          const r = await fetch(main + '/api/me', { headers: { Authorization: 'Bearer ' + String(b.token || '') }, signal: AbortSignal.timeout(8000) });
          if (!r.ok) return json(res, 401, { error: 'Skjold Musikk godtok ikke innloggingen din' }), true;
          const u = await r.json();
          if (u.role !== 'admin') return json(res, 403, { error: 'Bare admin i Skjold Musikk kan logge inn i Skjold Backup' }), true;
          x.status = 'approved'; x.user = u.username; return json(res, 200, { ok: true }), true;
        } catch (e) { return json(res, 502, { error: 'Fikk ikke kontakt med Skjold Musikk: ' + e.message }), true }
      }
      // Passkey: logg inn
      if (p === '/api/passkey/login/options' && req.method === 'POST') {
        let rp; try { rp = rpOf(req) } catch (e) { return json(res, 400, { error: e.message }), true }
        return json(res, 200, passkeyOptions(req)), true;
      }
      if (p === '/api/passkey/login' && req.method === 'POST') {
        const b = await body(req); let pk;
        if (låst(req)) return json(res, 429, { error: 'For mange forsøk. Vent litt og prøv igjen.' }), true;
        try { pk = await verifyPasskey(req, b.flow, b.response) } catch (e) { feil(req); return json(res, e.status || 401, { error: e.message }), true }
        startSession(res, { via: 'passkey' }, isHttps(req)); log('hytte', `logget inn med passkey (${pk.name || 'passkey'})`, 'ok');
        return json(res, 200, { ok: true }), true;
      }
      return false;
    },

    /** Ruter som krever innlogging (oppsett av tofaktor og passkeys). */
    async route(p, req, res, json, body) {
      if (p === '/api/2fa/setup' && req.method === 'POST') {
        const secret = b32enc(crypto.randomBytes(20));
        challenges.set('totp', { c: secret, at: Date.now() });
        const label = encodeURIComponent('Skjold Backup:' + (ctx.selfName() || 'hytte'));
        return json(res, 200, { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Skjold Backup')}&period=30&digits=6` }), true;
      }
      if (p === '/api/2fa/enable' && req.method === 'POST') {
        const b = await body(req), x = challenges.get('totp');
        if (!x) return json(res, 400, { error: 'Start oppsettet på nytt' }), true;
        const now = Math.floor(Date.now() / 30000), c = String(b.code || '').replace(/\D/g, '');
        if (![now - 1, now, now + 1].some(s => totp(x.c, s) === c)) return json(res, 400, { error: 'Feil kode – prøv den neste som vises' }), true;
        challenges.delete('totp'); cfg.auth.totp = { secret: x.c, last: now }; saveCfg(); log('hytte', 'tofaktor slått på', 'ok');
        return json(res, 200, { ok: true }), true;
      }
      if (p === '/api/2fa/disable' && req.method === 'POST') {
        const b = await body(req);
        if (hasPassword() && !passwordOk(b.password)) return json(res, 401, { error: 'Feil passord' }), true;
        if (!checkTotp(b.code)) return json(res, 401, { error: 'Feil kode' }), true;
        delete cfg.auth.totp; saveCfg(); log('hytte', 'tofaktor slått av', 'warn');
        return json(res, 200, { ok: true }), true;
      }
      if (p === '/api/passkey/register/options' && req.method === 'POST') {
        let rp; try { rp = rpOf(req) } catch (e) { return json(res, 400, { error: e.message }), true }
        const c = crypto.randomBytes(32).toString('base64url'); challenges.set('reg', { c, at: Date.now() });
        return json(res, 200, {
          challenge: c, rp: { name: 'Skjold Backup', id: rp.rpId }, user: { id: b64u('hytte-admin'), name: 'admin', displayName: 'Skjold Backup admin' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000, attestation: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
          excludeCredentials: ((cfg.auth && cfg.auth.passkeys) || []).map(p => ({ type: 'public-key', id: p.id })),
        }), true;
      }
      if (p === '/api/passkey/register' && req.method === 'POST') {
        let rp; try { rp = rpOf(req) } catch (e) { return json(res, 400, { error: e.message }), true }
        const b = await body(req), c = takeChallenge('reg'), r = b.response || {};
        if (!c) return json(res, 400, { error: 'Registreringen gikk ut på tid. Prøv igjen.' }), true;
        try {
          checkClient(r.clientDataJSON, 'webauthn.create', c, rp.origin);
          const att = cbor(Buffer.from(r.attestationObject, 'base64url')).value, a = parseAuthData(att.get('authData'));
          if (!a.rpIdHash.equals(crypto.createHash('sha256').update(rp.rpId).digest())) throw new Error('Feil domene');
          if (!a.credId || !a.cose) throw new Error('Mangler nøkkel');
          const { key } = coseToKey(a.cose);
          cfg.auth.passkeys = cfg.auth.passkeys || [];
          cfg.auth.passkeys.push({ id: b64u(a.credId), pem: key.export({ type: 'spki', format: 'pem' }), counter: a.counter, name: String(b.name || '').slice(0, 60) || 'Passkey', created: Date.now() });
          saveCfg(); log('hytte', 'passkey lagt til', 'ok');
        } catch (e) { return json(res, 400, { error: 'Passkey ble ikke godtatt: ' + e.message }), true }
        return json(res, 200, { ok: true }), true;
      }
      let m;
      if ((m = /^\/api\/passkey\/([\w-]+)$/.exec(p)) && req.method === 'DELETE') {
        cfg.auth.passkeys = (cfg.auth.passkeys || []).filter(x => x.id !== m[1]); saveCfg();
        return json(res, 200, { ok: true }), true;
      }
      return false;
    },
  };
};
