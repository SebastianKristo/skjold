// Skjold Cloud: kobling med kode (som TV-innlogging, RFC 8628), automatisk kobling med nøkkel (SKJOLD_CLOUD_KEY)
// og Skjold-adressen via Cloudflare-tunnel.
// Hemmeligheter (koblingsnøkkel, server_secret, tunnel-token, OIDC-nøkkel) lagres i innstillingene og skrives
// aldri til logg eller til klienten.
import { spawn as nodeSpawn } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, delimiter, isAbsolute } from 'node:path';
import { hostname, networkInterfaces } from 'node:os';

export const CLOUD_URL = 'https://hjem.skjold-lab.com';
export const KIND = 'skjold-skriv';
// Navnet blir en del av adressen skriv-<navn>.skjold-lab.com
export const NAME_RE = /^(?!.*--)[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

const KEY = 'cloud';
// Egen lagring for nøkkelen og instance_id, så de overlever «Koble fra».
const KEY_AUTO = 'cloudAuto';
// Koblingsnøkkelen fra Skjold Cloud. Vi sjekker bare forstavelsen og at den ikke har mellomrom.
export const CLOUD_KEY_RE = /^skk_[\x21-\x7e]{4,250}$/;
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const sha = v => createHash('sha256').update(String(v)).digest('hex');
// Ventetid før neste forsøk ved 429 og 5xx: 30 s, 1 min, 2 min … maks 30 min.
export const autoDelay = (n, base = 30000) => Math.min(base * 2 ** n, base * 60);
const trim = u => String(u || '').replace(/\/+$/, '');
export const CALLBACK = '/api/auth/skjold/callback';
// Navnet Skjold Cloud viser. I Docker er vertsnavnet container-ID-en (f.eks. 20d44b8c1f49), så da brukes «Skjold Skriv».
export function serverName(h = hostname()) {
  const n = String(h || '').trim();
  return !n || /^[0-9a-f]{12}([0-9a-f]{52})?$/i.test(n) || n === 'localhost' ? 'Skjold Skriv' : n;
}

// Første IPv4-adresse på nettet (ikke 127.0.0.1). I Docker er dette containerens adresse.
export function lanIp() {
  for (const list of Object.values(networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '';
}

// Finner cloudflared i PATH (eller CLOUDFLARED_BIN). Mangler den, kjører Skriv uten tunnel.
export function findBin(bin = process.env.CLOUDFLARED_BIN || 'cloudflared') {
  if (isAbsolute(bin)) return existsSync(bin) ? bin : '';
  for (const d of String(process.env.PATH || '').split(delimiter)) if (d && existsSync(join(d, bin))) return join(d, bin);
  return '';
}

// cloudflared som underprosess. Tokenet går i miljøvariabelen TUNNEL_TOKEN, så det ikke vises i ps.
// Dør prosessen, startes den på nytt med økende ventetid (1 s, 2 s, 4 s … maks 60 s).
export function createTunnel({ spawnImpl = nodeSpawn, bin = findBin, log = () => {} } = {}) {
  let child = null, token = '', timer = null, delay = 1000, startedAt = 0, warned = false, lastLine = '';
  const st = { running: false, restarts: 0, lastError: '', available: true };
  const clean = s => (token ? String(s).split(token).join('••••') : String(s));
  function run() {
    timer = null;
    if (!token) return;
    const path = typeof bin === 'function' ? bin() : bin;
    if (!path) {
      st.available = false;
      st.lastError = 'cloudflared er ikke installert';
      if (!warned) { warned = true; log({ ok: false, txt: 'Fant ikke cloudflared. Skjold-adressen virker ikke før den er installert.' }) }
      return;
    }
    st.available = true;
    const env = { ...process.env, TUNNEL_TOKEN: token };
    try {
      child = spawnImpl(path, ['tunnel', '--no-autoupdate', 'run'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { return retry('Kunne ikke starte cloudflared: ' + clean(e.message)) }
    startedAt = Date.now();
    st.running = true;
    lastLine = '';
    if (!st.restarts) log({ ok: true, txt: 'Tunnelen til Skjold Cloud er startet.' });
    const me = child;
    const onData = b => { const l = clean(b).trim().split('\n').filter(x => x.trim() && !/^See '/.test(x)).pop(); if (l) lastLine = l.slice(0, 300) };
    me.stdout?.on('data', onData);
    me.stderr?.on('data', onData);
    me.on('error', e => { if (child === me) { child = null; st.running = false; retry('cloudflared: ' + clean(e.message)) } });
    me.on('exit', code => {
      if (child !== me) return;
      child = null;
      st.running = false;
      // Kjørte den lenge, begynner ventetiden på nytt.
      if (Date.now() - startedAt > 60000) delay = 1000;
      retry('cloudflared stoppet (kode ' + code + ')' + (lastLine ? ': ' + lastLine : ''));
    });
  }
  function retry(msg) {
    st.lastError = msg;
    if (!token) return;
    st.restarts++;
    log({ ok: false, txt: msg.replace(/\.$/, '') + '. Prøver igjen om ' + Math.round(delay / 1000) + ' s.' });
    clearTimeout(timer);
    timer = setTimeout(run, delay);
    timer.unref?.();
    delay = Math.min(delay * 2, 60000);
  }
  return {
    start(t) {
      if (!t) return this.stop();
      if (t === token && (child || timer)) return;
      this.stop();
      token = t; delay = 1000; st.restarts = 0; st.lastError = '';
      run();
    },
    stop() {
      token = '';
      clearTimeout(timer); timer = null;
      const c = child; child = null; st.running = false;
      if (c) { try { c.kill('SIGTERM') } catch { /* */ } }
    },
    status: () => ({ ...st })
  };
}

// Kobling og fjerntilgang. getSetting/setSetting er innstillingene i SQLite.
// autoBaseMs brukes bare i tester (kortere ventetid mellom forsøk).
// onPaired kalles når Skriv er koblet (med kode eller nøkkel), så medlemmene kan synkes straks.
export function createCloud({ db, getSetting, setSetting, cfg, fetchImpl = fetch, tunnel, log = () => {}, version = '', pollMs = 0, autoBaseMs = 30000, onPaired = () => {} }) {
  const issuer = () => trim(cfg.cloudUrl || CLOUD_URL);
  const saved = () => getSetting(db, KEY, {}) || {};
  const save = v => setSetting(db, KEY, v);
  const autoSaved = () => getSetting(db, KEY_AUTO, {}) || {};
  const autoSave = v => setSetting(db, KEY_AUTO, { ...autoSaved(), ...v });
  let pair = null, pollTimer = null;
  // Automatisk kobling: status vises i fanen «Skjold Cloud».
  let auto = { status: 'off', error: '', nextAt: 0, attempts: 0 }, autoTimer = null, autoRun = null;

  const call = async (method, path, body, auth) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (typeof auth === 'string') headers.authorization = 'Bearer ' + auth;
    else if (auth) headers.authorization = 'Basic ' + Buffer.from(auth.serverId + ':' + auth.serverSecret).toString('base64');
    let r;
    try {
      r = await fetchImpl(issuer() + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    } catch (e) {
      return { status: 0, data: { error: 'network', error_description: 'Fikk ikke kontakt med Skjold Cloud: ' + e.message } };
    }
    let data = {};
    try { data = await r.json() } catch { /* tomt svar */ }
    return { status: r.status, data: data || {} };
  };
  const errText = (res, fallback) => res.data?.error_description || res.data?.error || fallback + ' (HTTP ' + res.status + ')';

  const connected = () => { const c = saved(); return !!(c.serverId && c.serverSecret) };
  const remoteOn = c => !!(c.remote?.enabled && c.remote.url && c.tunnelToken);
  // Skjold-adressen når Skriv er koblet og fjerntilgang er på.
  const linkUrl = () => { const c = saved(); return connected() && remoteOn(c) ? trim(c.remote.url) : '' };
  const syncTunnel = () => { const c = saved(); tunnel?.start(connected() && remoteOn(c) ? c.tunnelToken : '') };

  const applyRemote = (c, rem) => {
    if (rem && rem.enabled && rem.url) {
      c.remote = { enabled: true, hostname: rem.hostname || '', url: trim(rem.url), tunnelId: rem.tunnel_id || c.remote?.tunnelId || '' };
      if (rem.tunnel_token) c.tunnelToken = rem.tunnel_token;
    } else {
      c.remote = { enabled: false, hostname: c.remote?.hostname || '', url: '', error: rem?.error || '' };
      delete c.tunnelToken;
    }
    return c;
  };

  const localUrls = extra => {
    const out = [], remote = linkUrl();
    // Adressen admin brukte ved kobling med kode lagres, så den er med også ved oppstart.
    for (const u of [...(extra || []), ...(saved().localUrls || []), cfg.localUrl, lanIp() && 'http://' + lanIp() + ':' + cfg.extPort])
      if (u && /^https?:\/\//.test(u) && !/\/\/(localhost|127\.|\[::1\])/.test(u) && !out.includes(trim(u)) && trim(u) !== remote) out.push(trim(u));
    return out;
  };

  // «Logg inn med Skjold»: tilbakekallsadressen på Skjold-adressen og på hver lokale adresse.
  const redirectBases = extra => [...new Set([linkUrl(), ...localUrls(extra)].filter(Boolean))];
  const redirectUris = extra => redirectBases(extra).map(b => b + CALLBACK);

  // Lagrer svaret fra pair/poll eller pair/auto. Samme format for begge.
  const store = (d, extra = {}) => {
    const c = applyRemote({
      serverId: d.server_id, serverSecret: d.server_secret, issuer: issuer(),
      account: d.account ? { sub: d.account.sub || '', email: d.account.email || '', name: d.account.name || '', picture: d.account.picture || '' } : null,
      oidc: d.oidc || null, pairedAt: Date.now(), ...extra
    }, d.remote);
    save(c);
    return c;
  };

  // instance_id: 32 tilfeldige tegn, laget én gang og lagret varig.
  const instanceId = () => {
    let id = autoSaved().instanceId;
    if (!/^[A-Za-z0-9]{32}$/.test(id || '')) {
      id = Array.from({ length: 32 }, () => ID_CHARS[randomInt(ID_CHARS.length)]).join('');
      autoSave({ instanceId: id });
    }
    return id;
  };
  // Miljøvariabelen vinner over nøkkelen i innstillingene.
  const autoKey = () => cfg.cloudKey ? { key: cfg.cloudKey, source: 'env' } : autoSaved().key ? { key: autoSaved().key, source: 'settings' } : { key: '', source: '' };
  const stopAuto = () => { clearTimeout(autoTimer); autoTimer = null };

  async function autoConnect() {
    if (autoRun) return autoRun;
    autoRun = (async () => {
      stopAuto();
      const { key } = autoKey();
      if (!key) { auto = { status: 'off', error: '', nextAt: 0, attempts: 0 }; return }
      if (connected()) { auto = { ...auto, status: saved().auto ? 'done' : 'off', error: '', nextAt: 0 }; return }
      // Avvist nøkkel: ikke prøv igjen før den er byttet.
      if (autoSaved().invalid === sha(key)) { auto = { status: 'invalid', error: 'Skjold Cloud avviste nøkkelen. Lag en ny nøkkel og legg den inn.', nextAt: 0, attempts: 0 }; return }
      auto = { ...auto, status: 'connecting', error: '', nextAt: 0 };
      const res = await call('POST', '/api/cloud/pair/auto', {
        kind: KIND, name: String(serverName()).slice(0, 80), version, port: cfg.port, upstream: '127.0.0.1',
        urls: { remote: '', local: localUrls() }, redirect_uris: redirectUris(), instance_id: instanceId()
      }, key);
      if (autoKey().key !== key) return; // nøkkelen er byttet imens
      if (connected()) { auto = { ...auto, status: saved().auto ? 'done' : 'off' }; return } // koblet med kode imens
      if (res.status === 200 && res.data?.server_id && res.data?.server_secret) {
        const c = store(res.data, { auto: true });
        auto = { status: 'done', error: '', nextAt: 0, attempts: 0 };
        log({ ok: true, txt: 'Koblet automatisk til Skjold Cloud' + (c.account?.email ? ' som ' + c.account.email : '') + '.' });
        syncTunnel();
        onPaired(c);
        return;
      }
      if (res.status === 401) {
        autoSave({ invalid: sha(key) });
        auto = { status: 'invalid', error: 'Skjold Cloud avviste nøkkelen. Lag en ny nøkkel og legg den inn.', nextAt: 0, attempts: 0 };
        log({ ok: false, txt: 'Automatisk kobling: Skjold Cloud avviste nøkkelen (SKJOLD_CLOUD_KEY). Prøver ikke igjen før nøkkelen er byttet.' });
        return;
      }
      if (res.status === 0 || res.status === 429 || res.status >= 500) {
        const ms = autoDelay(auto.attempts, autoBaseMs);
        const why = res.status === 0 ? 'fikk ikke kontakt' : res.status === 429 ? 'for mange forsøk' : 'feil hos Skjold Cloud (HTTP ' + res.status + ')';
        auto = { status: 'waiting', error: 'Automatisk kobling: ' + why + '.', nextAt: Date.now() + ms, attempts: auto.attempts + 1 };
        log({ ok: false, txt: 'Automatisk kobling: ' + why + '. Prøver igjen om ' + (ms >= 60000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s') + '.' });
        autoTimer = setTimeout(() => { autoTimer = null; autoConnect() }, ms);
        autoTimer.unref?.();
        return;
      }
      auto = { status: 'error', error: errText(res, 'Skjold Cloud avviste den automatiske koblingen'), nextAt: 0, attempts: 0 };
      log({ ok: false, txt: 'Automatisk kobling: ' + auto.error });
    })().finally(() => { autoRun = null });
    return autoRun;
  }

  const autoView = () => {
    const { key, source } = autoKey();
    return {
      source, keySet: !!key, envKey: !!cfg.cloudKey,
      // Bare de fire siste tegnene vises, så admin ser hvilken nøkkel som er i bruk.
      keyHint: key ? 'skk_••••' + key.slice(-4) : '',
      status: auto.status, error: auto.error, nextAt: auto.nextAt
    };
  };

  function stopPoll() { clearTimeout(pollTimer); pollTimer = null }
  function schedule(ms) {
    stopPoll();
    pollTimer = setTimeout(() => poll(), ms);
    pollTimer.unref?.();
  }
  async function poll() {
    pollTimer = null;
    const p = pair;
    if (!p || p.status !== 'pending') return;
    if (Date.now() > p.expiresAt) { p.status = 'expired'; p.error = 'Koden er utløpt. Start på nytt.'; return }
    const res = await call('POST', '/api/cloud/pair/poll', { device_code: p.deviceCode });
    if (pair !== p) return; // avbrutt eller startet på nytt
    const code = res.data?.error;
    if (res.status === 200 && res.data.server_id && res.data.server_secret) {
      const c = store(res.data, p.localUrls?.length ? { localUrls: p.localUrls } : {});
      stopAuto();
      p.status = 'done'; p.deviceCode = '';
      log({ ok: true, txt: 'Koblet til Skjold Cloud' + (c.account?.email ? ' som ' + c.account.email : '') + '.' });
      syncTunnel();
      onPaired(c);
      return;
    }
    if (res.status === 428 || code === 'authorization_pending') return schedule(p.interval);
    if (res.status === 429 || code === 'slow_down') { p.interval += pollMs || 5000; return schedule(p.interval) }
    if (code === 'expired_token') { p.status = 'expired'; p.error = 'Koden er utløpt. Start på nytt.'; return }
    if (code === 'access_denied') { p.status = 'denied'; p.error = 'Koblingen ble avvist i Skjold Cloud.'; return }
    if (res.status === 0 || res.status >= 500) return schedule(p.interval + (pollMs || 5000)); // prøv igjen ved nettfeil
    p.status = 'error'; p.error = errText(res, 'Skjold Cloud avviste koblingen');
  }

  const pairView = () => pair && {
    status: pair.status, userCode: pair.userCode, verificationUri: pair.verificationUri,
    verificationUriComplete: pair.verificationUriComplete, expiresAt: pair.expiresAt, error: pair.error || ''
  };

  const self = {
    linkUrl,
    connected,
    // Koblingen for appvelgeren (naboene på samme konto). Brukes bare på serveren; sendes aldri til nettleseren.
    kobling: () => { const c = saved(); return connected() ? { url: issuer(), server_id: c.serverId, server_secret: c.serverSecret } : null },
    issuer,
    redirectBases,
    // OIDC-klienten fra koblingssvaret. Uten client_id finnes ingen «Logg inn med Skjold».
    oidc() {
      const c = saved(), o = c.oidc;
      if (!connected() || !o || !o.client_id) return null;
      return { issuer: trim(o.issuer || c.issuer || issuer()), clientId: o.client_id, clientSecret: o.client_secret || '' };
    },
    account: () => (connected() ? saved().account || null : null),
    // Medlemmene av serveren i Skjold Cloud: [{ sub, name, email, picture, role }].
    async members() {
      const c = saved();
      if (!connected()) return { ok: false, status: 409, members: [] };
      const res = await call('GET', '/api/cloud/servers/' + encodeURIComponent(c.serverId) + '/members', undefined, c);
      const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.members) ? res.data.members : null;
      return res.status === 200 && list ? { ok: true, status: 200, members: list } : { ok: false, status: res.status, members: [], error: errText(res, 'Kunne ikke hente medlemmene') };
    },
    status() {
      const c = saved();
      return {
        connected: connected(), issuer: c.issuer || issuer(), serverId: c.serverId || '', account: c.account || null,
        remote: c.remote ? { enabled: remoteOn(c), hostname: c.remote.hostname || '', url: remoteOn(c) ? c.remote.url : '', error: c.remote.error || '' } : { enabled: false, hostname: '', url: '', error: '' },
        name: c.name || '', tunnel: tunnel ? tunnel.status() : null, pair: pairView(),
        // «Koblet automatisk» når koblingen kom fra nøkkelen.
        autoPaired: connected() && !!c.auto, auto: autoView()
      };
    },
    autoConnect,
    // Admin legger inn (eller fjerner) nøkkelen i fanen. Kobler til straks hvis Skriv ikke er koblet.
    async setKey(key) {
      const k = String(key || '').trim();
      if (k && !CLOUD_KEY_RE.test(k)) return { ok: false, status: 400, error: 'Nøkkelen skal begynne med skk_ og kan ikke ha mellomrom.' };
      const a = autoSaved();
      autoSave({ key: k, invalid: k && a.invalid === sha(k) ? a.invalid : '' });
      // Venter på et forsøk som pågår, så den nye nøkkelen blir prøvd.
      if (autoRun) await autoRun.catch(() => {});
      auto = { status: 'off', error: '', nextAt: 0, attempts: 0 };
      if (k && !cfg.cloudKey) await autoConnect();
      else if (!k) stopAuto();
      return { ok: true };
    },
    async startPair({ name, extraUrls } = {}) {
      stopPoll();
      pair = null;
      const res = await call('POST', '/api/cloud/pair/start', {
        kind: KIND, name: String(name || serverName()).slice(0, 80), version, port: cfg.port,
        urls: { remote: linkUrl(), local: localUrls(extraUrls) }, redirect_uris: redirectUris(extraUrls)
      });
      if (res.status !== 200 || !res.data.device_code) return { ok: false, status: res.status || 502, error: errText(res, 'Kunne ikke starte koblingen') };
      const d = res.data;
      pair = {
        status: 'pending', deviceCode: d.device_code, userCode: d.user_code, verificationUri: d.verification_uri,
        verificationUriComplete: d.verification_uri_complete || d.verification_uri,
        expiresAt: Date.now() + (Number(d.expires_in) || 600) * 1000,
        // pollMs brukes bare i tester; ellers ventes det så lenge Skjold Cloud ber om (minst 1 s).
        interval: pollMs || Math.max(1000, (Number(d.interval) || 3) * 1000),
        localUrls: localUrls(extraUrls)
      };
      schedule(pair.interval);
      return { ok: true, pair: pairView() };
    },
    cancelPair() { stopPoll(); pair = null },
    poll, // for tester
    async setRemote({ enabled, name }) {
      const c = saved();
      if (!connected()) return { ok: false, status: 409, error: 'Skriv er ikke koblet til Skjold Cloud.' };
      const auth = c;
      if (enabled) {
        const n = String(name || c.remote?.hostname?.replace(/^skriv-/, '').split('.')[0] || '').trim().toLowerCase();
        if (!NAME_RE.test(n)) return { ok: false, status: 400, error: 'Navnet kan bare ha små bokstaver, tall og bindestrek (3–30 tegn, ikke to bindestreker etter hverandre).' };
        const res = await call('PUT', '/api/cloud/servers/' + encodeURIComponent(c.serverId) + '/remote', { enabled: true, name: n }, auth);
        if (res.status !== 200) return { ok: false, status: res.status === 403 || res.status === 503 ? res.status : 502, error: errText(res, 'Skjold Cloud kunne ikke slå på fjerntilgang') };
        if (!res.data.enabled || !res.data.url) return { ok: false, status: 502, error: errText(res, 'Skjold Cloud slo ikke på fjerntilgang') };
        const next = applyRemote({ ...saved() }, { ...res.data, enabled: true });
        next.name = n;
        save(next);
      } else {
        const res = await call('PUT', '/api/cloud/servers/' + encodeURIComponent(c.serverId) + '/remote', { enabled: false }, auth);
        if (res.status !== 200 && res.status !== 404) return { ok: false, status: res.status === 403 || res.status === 503 ? res.status : 502, error: errText(res, 'Skjold Cloud kunne ikke slå av fjerntilgang') };
        save(applyRemote({ ...saved() }, { enabled: false }));
      }
      syncTunnel();
      // Skjold-adressen er endret: meld fra om nye tilbakekallsadresser for innloggingen.
      self.report().catch(() => {});
      return { ok: true };
    },
    // Oppdaterer navn, versjon og adresser i Skjold Cloud (ved oppstart).
    async report(name) {
      const c = saved();
      if (!connected()) return { ok: false };
      const res = await call('PUT', '/api/cloud/servers/' + encodeURIComponent(c.serverId), {
        name: String(name || serverName()).slice(0, 80), version, port: cfg.port, urls: { remote: linkUrl(), local: localUrls() },
        redirect_uris: redirectUris()
      }, c);
      return { ok: res.status === 200, status: res.status };
    },
    async disconnect() {
      stopPoll(); stopAuto(); pair = null;
      auto = { status: 'off', error: '', nextAt: 0, attempts: 0 };
      const c = saved();
      let cloudError = '';
      if (c.serverId && c.serverSecret) {
        const res = await call('DELETE', '/api/cloud/servers/' + encodeURIComponent(c.serverId), undefined, c);
        // 401/404: allerede fjernet i Skjold Cloud. Lokalt kobles det fra uansett.
        if (res.status !== 200 && res.status !== 204 && res.status !== 401 && res.status !== 404) cloudError = errText(res, 'Skjold Cloud svarte ikke');
      }
      save({});
      tunnel?.stop();
      log({ ok: true, txt: 'Koblet fra Skjold Cloud.' });
      return { ok: true, cloudError };
    },
    // Ved oppstart: start tunnelen, og koble til automatisk hvis nøkkelen er satt og Skriv ikke er koblet.
    start() { syncTunnel(); return autoConnect() },
    stop() { stopPoll(); stopAuto(); tunnel?.stop() }
  };
  return self;
}
