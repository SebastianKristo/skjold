// Hjelpere for testene: start den ekte serveren med midlertidige mapper, en falsk Skjold Cloud og en falsk tailscale.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), net = require('net'), http = require('http');
const { spawn } = require('child_process');

const ledigPort = () => new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) });
const vent = ms => new Promise(r => setTimeout(r, ms));
async function ventPå(fn, ms = 15000, hva = 'tidsavbrudd') {
  const slutt = Date.now() + ms;
  while (Date.now() < slutt) { const v = await fn(); if (v) return v; await vent(100) }
  throw new Error(hva);
}

// ── Falsk Skjold Cloud ──────────────────────────────────────────────────────
// Nøkler: skk_god… gir 200, skk_feil… gir 401, skk_nede… gir 503 de første `nede` gangene og så 200.
async function falskCloud() {
  const port = await ledigPort(), base = 'http://127.0.0.1:' + port;
  const S = {
    base, auto: [], puts: [], nede: 2, kodeGodkjent: false, koder: new Map(),
    bruker: { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eksempel', picture: '/oauth/bilde/eier-1?v=1' },
    medlemmer: [{ sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eksempel', role: 'owner' }],
    // Auto-kobling: de andre serverne på kontoen, og tokenene Skjold Cloud har laget
    naboer: [], tokens: [], nøkkel: crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }),
    // Statussiden: kommandoene i svaret på hjerteslaget, svarene på dem, varslene og sid-en i id_token
    kommandoer: [], kommandoSvar: [], varsler: [], sid: 'sid-1',
  };
  const jwk = () => ({ ...S.nøkkel.publicKey.export({ format: 'jwk' }), kid: 'test1', alg: 'ES256', use: 'sig' });
  const signer = (c, typ = 'JWT') => { const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), d = b({ alg: 'ES256', typ, kid: 'test1' }) + '.' + b(c);
    return d + '.' + crypto.sign('sha256', Buffer.from(d), { key: S.nøkkel.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url') };
  // logout_token som Skjold Cloud sender ved felles utlogging (back-channel)
  S.logoutToken = (ekstra = {}) => { const t = Math.floor(Date.now() / 1000); return signer({ iss: base, aud: 'cli_backup', iat: t, exp: t + 120, jti: crypto.randomUUID(),
    sub: S.bruker.sub, sid: S.sid, events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...ekstra }, 'logout+jwt') };
  const kobling = () => ({ server_id: 'srv_1', server_secret: 'srv-hemmelighet', oidc: { issuer: base, client_id: 'cli_backup', client_secret: 'cli-hemmelighet' },
    account: { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eksempel', picture: '/oauth/bilde/eier-1?v=1' },
    remote: { enabled: true, hostname: 'backup.eksempel.no', url: 'https://backup.eksempel.no', tunnel_id: 't1', tunnel_token: 'tunnel-hemmelighet' } });
  const basicOk = req => req.headers.authorization === 'Basic ' + Buffer.from('srv_1:srv-hemmelighet').toString('base64');
  const send = (res, code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)) };
  const les = req => new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => r(b)) });
  S.server = http.createServer(async (req, res) => {
    const u = new URL(req.url, base), p = u.pathname, raw = await les(req);
    const j = (() => { try { return JSON.parse(raw) } catch (e) { return {} } })();
    if (p === '/api/cloud/pair/auto' && req.method === 'POST') {
      const k = String(req.headers.authorization || '').replace(/^Bearer /, '');
      S.auto.push({ key: k, body: j });
      if (k.startsWith('skk_feil')) return send(res, 401, { error: 'invalid_client' });
      if (k.startsWith('skk_nede') && S.nede-- > 0) return send(res, 503, { error: 'temporarily_unavailable' });
      return send(res, 200, kobling());
    }
    if (p === '/api/cloud/pair/start' && req.method === 'POST') return send(res, 200, { device_code: 'dc_1', user_code: 'BKUP-1234', verification_uri: base + '/koble', verification_uri_complete: base + '/koble?kode=BKUP-1234', expires_in: 600, interval: 1 });
    if (p === '/api/cloud/pair/poll' && req.method === 'POST') return S.kodeGodkjent ? send(res, 200, kobling()) : send(res, 428, { error: 'authorization_pending' });
    if (p === '/api/cloud/servers/srv_1' && req.method === 'PUT') { if (!basicOk(req)) return send(res, 401, {}); S.puts.push(j); return send(res, 200, { ok: true, server_id: 'srv_1', kommandoer: S.kommandoer }) }
    if (p === '/api/cloud/servers/srv_1/varsel' && req.method === 'POST') { if (!basicOk(req)) return send(res, 401, {}); S.varsler.push(j); return send(res, 202, { ok: true }) }
    if (p.startsWith('/api/cloud/servers/srv_1/kommando/') && req.method === 'POST') { if (!basicOk(req)) return send(res, 401, {}); S.kommandoSvar.push({ id: p.split('/').pop(), ...j }); return send(res, 200, { ok: true }) }
    if (p === '/api/cloud/servers/srv_1' && req.method === 'DELETE') return send(res, basicOk(req) ? 200 : 401, {});
    if (p === '/.well-known/jwks.json') return send(res, 200, { keys: [jwk()] });
    if (p === '/api/cloud/servers/srv_1/naboer') {
      if (!basicOk(req)) return send(res, 401, {});
      const k = (u.searchParams.get('kind') || '').split(',').filter(Boolean);
      return send(res, 200, { servers: S.naboer.filter(x => !k.length || k.includes(x.kind)) });
    }
    if (p === '/api/cloud/servers/srv_1/tjenestetoken' && req.method === 'POST') {
      if (!basicOk(req)) return send(res, 401, {});
      if (!S.naboer.some(x => x.server_id === j.til)) return send(res, 404, { error: 'unknown_server' });
      const t = Math.floor(Date.now() / 1000);
      S.tokens.push(j);
      return send(res, 200, { token: signer({ iss: base, aud: 'skjold-server:' + j.til, sub: 'skjold-server:srv_1', typ: 'skjold-tjeneste', kind_fra: 'skjold-backup', konto: 'eier-1', scope: j.scope, iat: t, exp: t + 300 }), expires_in: 300, scope: j.scope });
    }
    if (p === '/api/cloud/servers/srv_1/members') return basicOk(req) ? send(res, 200, S.medlemmer) : send(res, 401, {});
    if (p.startsWith('/oauth/bilde/')) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3b4a6b"/><circle cx="32" cy="25" r="12" fill="#e9d5b5"/><path d="M10 62c3-14 13-20 22-20s19 6 22 20z" fill="#e9d5b5"/></svg>') }
    if (p === '/.well-known/openid-configuration') return send(res, 200, { issuer: base, authorization_endpoint: base + '/oauth/authorize', token_endpoint: base + '/oauth/token', userinfo_endpoint: base + '/oauth/userinfo', jwks_uri: base + '/oauth/jwks' });
    if (p === '/oauth/authorize') {
      const q = u.searchParams;
      if (q.get('code_challenge_method') !== 'S256' || q.get('client_id') !== 'cli_backup') return send(res, 400, { error: 'invalid_request' });
      const code = crypto.randomBytes(8).toString('hex');
      S.koder.set(code, { challenge: q.get('code_challenge'), redirect_uri: q.get('redirect_uri'), bruker: { ...S.bruker } });
      res.writeHead(302, { Location: q.get('redirect_uri') + '?' + new URLSearchParams({ code, state: q.get('state') }) }); return res.end();
    }
    if (p === '/oauth/token' && req.method === 'POST') {
      const f = new URLSearchParams(raw), c = S.koder.get(f.get('code')); S.koder.delete(f.get('code'));
      if (!c || f.get('client_secret') !== 'cli-hemmelighet' || f.get('redirect_uri') !== c.redirect_uri) return send(res, 400, { error: 'invalid_grant' });
      if (crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return send(res, 400, { error: 'invalid_grant', error_description: 'PKCE' });
      const tok = crypto.randomBytes(8).toString('hex'); S.koder.set('at:' + tok, c.bruker);
      const t = Math.floor(Date.now() / 1000);
      return send(res, 200, { access_token: tok, token_type: 'Bearer', id_token: signer({ iss: base, aud: 'cli_backup', sub: c.bruker.sub, sid: S.sid, iat: t, exp: t + 600 }) });
    }
    if (p === '/oauth/userinfo') { const b = S.koder.get('at:' + String(req.headers.authorization || '').replace(/^Bearer /, '')); return b ? send(res, 200, b) : send(res, 401, {}) }
    send(res, 404, {});
  }).listen(port, '127.0.0.1');
  await new Promise(r => S.server.once('listening', r));
  return S;
}

// ── Falsk tailscale (status --json fra fil, up gir en innloggingslenke) ─────
function falskTailscale(dir, status) {
  fs.mkdirSync(dir, { recursive: true });
  const json = path.join(dir, 'status.json'); fs.writeFileSync(json, JSON.stringify(status));
  fs.writeFileSync(path.join(dir, 'tailscale'), `#!/bin/sh
case "$1" in
  status) cat ${JSON.stringify(json)} ;;
  up) echo "To authenticate, visit:" >&2; printf '\\n\\thttps://login.tailscale.com/a/test123\\n\\n' >&2; sleep 20 ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  return dir;
}

// En liten nettleser: husker informasjonskapsler (per vert) og følger ikke omdirigeringer av seg selv.
function lagKlient(base) {
  const jar = {};
  const klient = {
    base, jar,
    async req(url, { method, body, headers = {}, form } = {}) {
      const full = url.startsWith('http') ? url : base + url;
      const h = { ...headers }, host = new URL(full).host;
      if (jar[host]) h.cookie = Object.entries(jar[host]).map(([k, v]) => k + '=' + v).join('; ');
      let b;
      if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; b = new URLSearchParams(form).toString() }
      else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body) }
      const r = await fetch(full, { method: method || (b ? 'POST' : 'GET'), headers: h, body: b, redirect: 'manual' });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); (jar[host] = jar[host] || {})[kv.slice(0, i)] = kv.slice(i + 1) }
      const t = await r.text(); let j; try { j = JSON.parse(t) } catch (e) { j = t }
      return { status: r.status, body: j, headers: r.headers };
    },
    api(p, o) { return klient.req(p, o) },
    // «Logg inn med Skjold» fra start til siste side. Gir svaret fra callback (eller der det stoppet).
    async skjoldLogin(start = '/api/auth/skjold/start') {
      const a = await klient.req(start); if (a.status !== 302) return a;
      const b = await klient.req(a.headers.get('location')); if (b.status !== 302) return b;
      return klient.req(b.headers.get('location'));
    },
  };
  return klient;
}

// ── Den ekte serveren ───────────────────────────────────────────────────────
async function startServer({ env = {}, kilde, port: fastPort } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
  const data = path.join(root, 'data'), arkiv = path.join(root, 'arkiv');
  fs.mkdirSync(data); fs.mkdirSync(arkiv);
  const port = fastPort || await ledigPort(), base = 'http://127.0.0.1:' + port;
  let logg = '';
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), DATA_DIR: data, DEST_ROOT: arkiv, SOURCE_ROOT: kilde || path.join(root, 'ingen-kilde'),
      HYTTE_DOCKER: '1', VAKT_PORT: '0', CLOUDFLARED_BIN: '/finnes/ikke/cloudflared', SKJOLD_CLOUD_RETRY_MS: '150', SKJOLD_LOCAL_URL: base, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', d => logg += d); proc.stderr.on('data', d => logg += d);
  await ventPå(async () => { try { return (await fetch(base + '/api/health')).ok } catch (e) { return false } }, 15000, 'serveren startet ikke');
  const klient = lagKlient(base);
  Object.assign(klient, { data, root, proc, logg: () => logg, stop() { try { proc.kill() } catch (e) {} fs.rmSync(root, { recursive: true, force: true }) } });
  return klient;
}

module.exports = { startServer, lagKlient, falskCloud, falskTailscale, ventPå, vent, ledigPort };
