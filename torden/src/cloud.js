// Skjold Torden · Skjold Cloud (kopi av backup/cloud.js, med egen type og navn): automatisk kobling med SKJOLD_CLOUD_KEY, kobling med kode og Skjold-adressen via
// Cloudflare-tunnel. Samme mønster som stack/cloud.js, uten avhengigheter.
// Hemmelighetene (nøkkelen, server_secret og tunnel-tokenet) ligger bare i <data>/cloud.json på serveren.
// De sendes aldri til nettleseren og skrives aldri til logg.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn: nodeSpawn } = require('child_process');

const KIND = 'skjold-torden';
const CLOUD_URL = '';
const trim = u => String(u || '').replace(/\/+$/, '');
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const CALLBACK = '/api/auth/skjold/callback';
// Adresser på hjemmenettet som kan meldes til Skjold Cloud av seg selv (localhost, private IP-er, Tailscale-IP-er,
// .local/.lan/.home.arpa/.internal og navn uten punktum). En offentlig adresse fra Host-feltet meldes aldri automatisk:
// da kunne hvem som helst som når serveren direkte, fått Skjold Cloud til å sende innloggingskoden til sin egen side.
function lokalAdresse(base) {
  let h; try { h = new URL(base).hostname.toLowerCase().replace(/^\[|\]$/g, '') } catch (e) { return false }
  return h === 'localhost' || h === '::1' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || /\.(local|lan|home\.arpa|internal)$/.test(h) || !h.includes('.');
}
const KEY_RE = /^skk_[A-Za-z0-9_-]{8,200}$/;

// Tilfeldig id på 32 tegn [A-Za-z0-9]. Lages én gang og lagres varig.
function newInstanceId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 32; i++) s += abc[crypto.randomInt(abc.length)];
  return s;
}

// Første IPv4-adresse på nettet (ikke 127.0.0.1). I Docker er dette containerens adresse.
function lanIp() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '';
}

// Finner cloudflared i PATH (eller CLOUDFLARED_BIN). Mangler den, kjører Torden som før, uten Skjold-adresse.
function findBin(bin = process.env.CLOUDFLARED_BIN || 'cloudflared') {
  if (path.isAbsolute(bin)) return fs.existsSync(bin) ? bin : '';
  for (const d of String(process.env.PATH || '').split(path.delimiter)) if (d && fs.existsSync(path.join(d, bin))) return path.join(d, bin);
  return '';
}

// cloudflared som underprosess. Tokenet går i miljøvariabelen TUNNEL_TOKEN, aldri som argument.
// Dør prosessen, startes den på nytt med økende ventetid (1, 2, 4 … 60 s).
function createTunnel({ spawn = nodeSpawn, bin = findBin, log = () => {}, baseMs = 1000, maxMs = 60000 } = {}) {
  let child = null, token = '', timer = null, delay = baseMs, startedAt = 0, warned = false, lastLine = '';
  const st = { running: false, restarts: 0, lastError: '', available: true };
  const clean = s => (token ? String(s).split(token).join('••••') : String(s));
  function run() {
    timer = null;
    if (!token) return;
    const file = typeof bin === 'function' ? bin() : bin;
    if (!file) {
      st.available = false;
      st.lastError = 'cloudflared er ikke installert';
      if (!warned) { warned = true; log('Fant ikke cloudflared. Skjold-adressen virker ikke før den er installert.') }
      return;
    }
    st.available = true;
    const env = { ...process.env, TUNNEL_TOKEN: token };
    try {
      child = spawn(file, ['tunnel', '--no-autoupdate', 'run'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { return retry('Kunne ikke starte cloudflared: ' + clean(e.message)) }
    startedAt = Date.now();
    st.running = true;
    lastLine = '';
    if (!st.restarts) log('Tunnelen til Skjold Cloud er startet.');
    const me = child;
    const onData = b => { const l = clean(b).trim().split('\n').filter(x => x.trim()).pop(); if (l) lastLine = l.slice(0, 300) };
    me.stdout && me.stdout.on('data', onData);
    me.stderr && me.stderr.on('data', onData);
    me.on('error', e => { if (child === me) { child = null; st.running = false; retry('cloudflared: ' + clean(e.message)) } });
    me.on('exit', code => {
      if (child !== me) return;
      child = null;
      st.running = false;
      // Kjørte den lenge, begynner ventetiden på nytt.
      if (Date.now() - startedAt > 60000) delay = baseMs;
      retry('cloudflared stoppet (kode ' + code + ')' + (lastLine ? ': ' + lastLine : ''));
    });
  }
  function retry(msg) {
    st.lastError = msg;
    if (!token) return;
    st.restarts++;
    log(msg.replace(/\.$/, '') + '. Prøver igjen om ' + Math.round(delay / 1000) + ' s.');
    clearTimeout(timer);
    timer = setTimeout(run, delay);
    timer.unref && timer.unref();
    delay = Math.min(delay * 2, maxMs);
  }
  return {
    start(t) {
      if (!t) return this.stop();
      if (t === token && (child || timer)) return;
      this.stop();
      token = t; delay = baseMs; st.restarts = 0; st.lastError = '';
      run();
    },
    stop() {
      token = '';
      clearTimeout(timer); timer = null;
      const c = child; child = null; st.running = false;
      if (c) { try { c.kill('SIGTERM') } catch (e) { /* allerede stoppet */ } }
    },
    status: () => ({ ...st })
  };
}

// Koblingen. Alt lagres i <dataDir>/cloud.json (modus 600).
// env: miljøet (SKJOLD_CLOUD_KEY, SKJOLD_CLOUD_URL …). retryMs/retryMaxMs: ventetid ved 429/5xx (30 s … 30 min).
function createCloud({ dataDir, env = process.env, fetchImpl = fetch, tunnel, log = m => console.log('[Skjold Cloud] ' + m),
  hjerteslagMs = 3 * 60000, version = '', port = 8282, retryMs = 30000, retryMaxMs = 30 * 60000, localHost = () => '' } = {}) {
  const FILE = path.join(dataDir, 'cloud.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {} } catch (e) { return {} } };
  const write = o => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(o, null, 2), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE) };
  let st = read();
  if (!st.instance_id) { st.instance_id = newInstanceId(); write(st) }
  const save = () => write(st);

  const cloudUrl = () => trim(st.pairing?.cloud_url || env.SKJOLD_CLOUD_URL || CLOUD_URL);
  // Nøkkel lagt inn i innstillingene går foran miljøvariabelen.
  const key = () => st.key || String(env.SKJOLD_CLOUD_KEY || '').trim();
  const keySource = () => (st.key ? 'admin' : env.SKJOLD_CLOUD_KEY ? 'env' : '');
  const connected = () => !!(st.pairing && st.pairing.server_id && st.pairing.server_secret);
  const remoteOn = () => !!(connected() && st.pairing.remote && st.pairing.remote.enabled && st.pairing.remote.url && st.pairing.tunnel_token);
  const publicUrl = () => (remoteOn() ? trim(st.pairing.remote.url) : '');
  const syncTunnel = () => tunnel && tunnel.start(remoteOn() ? st.pairing.tunnel_token : '');

  let code = null, codeTimer = null;   // kobling med kode: { device_code, user_code, verification_uri(_complete), expires_at, interval, state, error }
  const onPairedFns = [];
  const onPaired = () => { for (const f of onPairedFns) try { f() } catch (e) { /* ikke stopp */ } };
  let busy = null, retryTimer = null, attempt = 0, nextRetryAt = 0, state = connected() ? 'koblet' : 'av', lastError = '';
  if (!connected() && st.failed && st.failed.key === hash(key())) { state = 'ugyldig'; lastError = st.failed.error }

  const localUrls = () => {
    const out = [], own = String(env.SKJOLD_LOCAL_URL || '').trim(), host = localHost() || lanIp();
    for (const u of [own, host && 'http://' + host + ':' + port]) if (u && /^https?:\/\//.test(u) && !out.includes(trim(u))) out.push(trim(u));
    return out;
  };
  // Skjold-adressen (https://torden.skjold-lab.com) er på som standard. Torden har sin egen innlogging, så den
  // gjelder der også. SKJOLD_CLOUD_REMOTE=av slår adressen av.
  const remoteReq = () => (/^(0|av|nei|false|off)$/i.test(env.SKJOLD_CLOUD_REMOTE || '')
    ? { enabled: false } : { name: String(env.SKJOLD_CLOUD_REMOTE_NAME || 'torden').toLowerCase() });
  // Redirect-URI-er for «Logg inn med Skjold»: Skjold-adressen, hjemmenettet og adressene nettleserne faktisk har
  // brukt (webBases, høyst 10). Skjold Cloud lager innloggingsappen bare når serveren oppgir minst én.
  const redirects = () => [...new Set([
    ...(publicUrl() ? [publicUrl() + CALLBACK] : []),
    (localUrls()[0] || 'http://127.0.0.1:' + port) + CALLBACK,
    ...(st.web_bases || []).map(b => trim(b) + CALLBACK)
  ])];
  const name = () => String(env.SKJOLD_CLOUD_NAME || 'Skjold Torden').slice(0, 60);
  const info = () => ({ kind: KIND, name: name(), version, port, upstream: '127.0.0.1', urls: { remote: publicUrl(), local: localUrls() }, redirect_uris: redirects() });

  async function call(method, p, body, headers = {}) {
    if (st.pairing?.cloud_url && env.SKJOLD_CLOUD_URL && trim(env.SKJOLD_CLOUD_URL) !== cloudUrl()) {
      return { status: 409, data: { error: 'cloud_changed', error_description: 'Koble fra den gamle skyen før du bytter adresse.' } };
    }
    if (!cloudUrl()) return { status: 503, data: { error: 'cloud_missing', error_description: 'Sett SKJOLD_CLOUD_URL for din installasjon.' } };
    const h = { accept: 'application/json', ...headers };
    if (body !== undefined) h['content-type'] = 'application/json';
    let r;
    try { r = await fetchImpl(cloudUrl() + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) }) }
    catch (e) { return { status: 0, data: { error: 'network', error_description: 'Fikk ikke kontakt med Skjold Cloud: ' + (e.cause && e.cause.message || e.message) } } }
    let data = {};
    try { data = await r.json() } catch (e) { /* tomt svar */ }
    return { status: r.status, data: data || {} };
  }
  // Lagrer svaret fra pair/auto eller pair/poll (samme form).
  function savePairing(d, auto) {
    const rem = d.remote || {};
    st.pairing = {
      server_id: d.server_id, server_secret: d.server_secret, oidc: d.oidc || null,
      account: d.account ? { sub: d.account.sub || '', email: d.account.email || '', name: d.account.name || '', picture: d.account.picture || '' } : null,
      remote: rem.enabled ? { enabled: true, hostname: rem.hostname || '', url: trim(rem.url), tunnel_id: rem.tunnel_id || '' } : { enabled: false, error: rem.error || '' },
      tunnel_token: rem.enabled && rem.tunnel_token ? rem.tunnel_token : '',
      auto, paired_at: Date.now(), cloud_url: cloudUrl()
    };
    delete st.failed; delete st.paused;
    save();
    state = 'koblet'; lastError = ''; code = null;
    log('Koblet til Skjold Cloud' + (st.pairing.account && st.pairing.account.email ? ' som ' + st.pairing.account.email : '') + (auto ? '' : ' (med kode)') + '.');
    syncTunnel();
    report().catch(() => {});
    hjerteslag();
    onPaired();
  }
  // Tjenestetoken til de andre serverne på kontoen. Mangler fila (eldre fil-liste), virker resten som før.
  let tokenHenter = { hent: async () => { throw new Error('Oppdater Skjold Torden (skjold-tjenestetoken.js mangler)') }, tøm() {} };
  try {
    tokenHenter = require('./skjold-tjenestetoken').lagHenter({ cloudUrl, fetch: fetchImpl,
      serverId: () => (connected() ? st.pairing.server_id : ''), serverSecret: () => (connected() ? st.pairing.server_secret : '') });
  } catch (e) { /* se over */ }
  const basic = () => ({ authorization: 'Basic ' + Buffer.from(st.pairing.server_id + ':' + st.pairing.server_secret).toString('base64') });
  const errText = (res, fallback) => (res.data && (res.data.error_description || res.data.error)) || fallback + ' (HTTP ' + res.status + ')';

  function stopRetry() { clearTimeout(retryTimer); retryTimer = null; nextRetryAt = 0 }
  function scheduleRetry() {
    const ms = Math.min(retryMs * 2 ** attempt, retryMaxMs);
    attempt++;
    stopRetry();
    nextRetryAt = Date.now() + ms;
    retryTimer = setTimeout(() => { retryTimer = null; nextRetryAt = 0; pair() }, ms);
    retryTimer.unref && retryTimer.unref();
    return ms;
  }

  // Kobler til med nøkkelen. force: koble på nytt selv om Torden er koblet (ny nøkkel).
  function pair({ force = false } = {}) {
    if (busy) return busy;
    busy = (async () => {
      const k = key();
      if (!k) { state = connected() ? 'koblet' : 'av'; return status() }
      if (connected() && !force) return status();
      if (st.failed && st.failed.key === hash(k)) { state = 'ugyldig'; lastError = st.failed.error; return status() }
      state = 'kobler';
      const res = await call('POST', '/api/cloud/pair/auto', {
        ...info(), urls: { remote: '', local: localUrls() }, instance_id: st.instance_id, remote: remoteReq()
      }, { authorization: 'Bearer ' + k });
      const d = res.data || {};
      if (res.status === 200 && d.server_id && d.server_secret) {
        stopRetry(); attempt = 0;
        savePairing(d, true);
        return status();
      }
      if (res.status === 401) {
        stopRetry(); attempt = 0;
        lastError = 'Nøkkelen er ugyldig. Lag en ny koblingsnøkkel i Skjold Cloud og legg den inn.';
        st.failed = { key: hash(k), error: lastError };
        save();
        state = connected() ? 'koblet' : 'ugyldig';
        log('Kobling avvist (401 invalid_client): nøkkelen er ugyldig. Prøver ikke igjen før nøkkelen er byttet.');
        return status();
      }
      if (res.status === 0 || res.status === 429 || res.status >= 500) {
        lastError = errText(res, 'Skjold Cloud svarte ikke');
        const ms = scheduleRetry();
        state = connected() ? 'koblet' : 'venter';
        log('Kobling feilet (' + (res.status || 'nettfeil') + '). Prøver igjen om ' + Math.round(ms / 1000) + ' s.');
        return status();
      }
      stopRetry(); attempt = 0;
      lastError = errText(res, 'Skjold Cloud avviste koblingen');
      state = connected() ? 'koblet' : 'feil';
      log('Kobling avvist (HTTP ' + res.status + '): ' + lastError);
      return status();
    })().finally(() => { busy = null });
    return busy;
  }

  // Statussiden, varslene og kommandoene (skjold-cloud-status.js): felt() gir {helse, oppdatering, oidc} til hjerteslaget,
  // kommandoer(liste) får «Oppdater»/«Rull tilbake» fra svaret. Settes med koble() når resten av tjenesten er klar.
  const statusKobling = { felt: null, kommandoer: null };
  async function ekstraFelt() {
    if (!statusKobling.felt) return {};
    try { return (await statusKobling.felt({ offentlig: publicUrl(), lokal: localUrls()[0] || '' })) || {} }
    catch (e) { log('Fant ikke statusfeltene til hjerteslaget: ' + e.message); return {} }
  }
  // Hjerteslaget: navn, versjon og adresser, og helse (diskene, siste backup), oppdatering og oidc når de finnes.
  // Ved oppstart og så jevnlig (hjerteslagMs), så statussiden i Skjold Cloud ser at tjenesten er oppe.
  async function report() {
    if (!connected()) return { ok: false };
    const { kind, ...info0 } = info();
    // Mangler Skjold-adressen (f.eks. koblet før Skjold Cloud kjente Torden), ber hjerteslaget om den. Skjold Cloud lager
    // da tunnelen og sender `remote` med tokenet i svaret, så eieren slipper å koble fra og til.
    const grunn = !remoteOn() && remoteReq().enabled !== false ? { ...info0, remote: remoteReq() } : info0;
    const ekstra = await ekstraFelt();
    const sti = '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id);
    let res = await call('PUT', sti, { ...grunn, ...ekstra }, basic());
    // En eldre Skjold Cloud (eller et felt den ikke godtar) skal ikke stoppe hjerteslaget: send uten de nye feltene.
    if (res.status === 400 && Object.keys(ekstra).length) {
      log('Skjold Cloud avviste statusfeltene (' + errText(res, 'HTTP 400') + '). Sender hjerteslaget uten dem.');
      res = await call('PUT', sti, grunn, basic());
    }
    const rem = res.status === 200 && res.data && res.data.remote;
    if (rem && rem.enabled && rem.url && rem.tunnel_token && !remoteOn()) {
      st.pairing.remote = { enabled: true, hostname: rem.hostname || '', url: trim(rem.url), tunnel_id: rem.tunnel_id || '' };
      st.pairing.tunnel_token = rem.tunnel_token;
      save();
      log('Skjold-adressen er klar: ' + st.pairing.remote.url);
      syncTunnel();
    }
    if (res.status === 200 && res.data && Array.isArray(res.data.kommandoer) && res.data.kommandoer.length && statusKobling.kommandoer) statusKobling.kommandoer(res.data.kommandoer);
    if (res.status === 401) log('Skjold Cloud kjenner ikke igjen denne serveren lenger. Trykk «Koble fra» og koble til på nytt.');
    return { ok: res.status === 200, status: res.status };
  }

  let slagTimer = null;
  function hjerteslag() {
    if (slagTimer || !hjerteslagMs) return;
    slagTimer = setInterval(() => { if (connected()) report().catch(() => {}) }, hjerteslagMs);
    slagTimer.unref && slagTimer.unref();
  }

  function schedulePoll(extra = 0) {
    clearTimeout(codeTimer);
    if (!code || code.state !== 'pending') return;
    codeTimer = setTimeout(() => { pollCode().catch(() => {}) }, (code.interval + extra) * 1000);
    codeTimer.unref && codeTimer.unref();
  }
  // Spør Skjold Cloud én gang om koden er godkjent.
  async function pollCode() {
    if (!code || code.state !== 'pending') return status();
    if (Date.now() > code.expires_at) { code.state = 'expired'; return status() }
    const res = await call('POST', '/api/cloud/pair/poll', { device_code: code.device_code });
    const d = res.data || {};
    if (res.status === 200 && d.server_id && d.server_secret) { stopRetry(); savePairing(d, false); return status() }
    if (res.status === 428 || d.error === 'authorization_pending') schedulePoll();
    else if (res.status === 429 || d.error === 'slow_down') { code.interval += 2; schedulePoll() }
    else if (res.status === 0 || res.status >= 500) { code.error = errText(res, 'Skjold Cloud svarte ikke'); schedulePoll(3) }
    else if (d.error === 'expired_token') code.state = 'expired';
    else if (d.error === 'access_denied') code.state = 'denied';
    else { code.state = 'error'; code.error = errText(res, 'Skjold Cloud avviste koden') }
    return status();
  }

  // Profilbildet som hel adresse: Skjold Cloud gir ofte en sti (/oauth/bilde/<sub>?v=…) hos utstederen.
  const absPicture = pic => !pic ? '' : /^https?:\/\//i.test(pic) ? pic : pic.startsWith('/') ? trim((st.pairing && st.pairing.oidc && st.pairing.oidc.issuer) || cloudUrl()) + pic : '';
  function status() {
    const p = connected() ? st.pairing : null;
    return {
      state, connected: !!p, auto: !!(p && p.auto), cloudUrl: (p && p.cloud_url) || cloudUrl(),
      hasKey: !!key(), keySource: keySource(), paused: !!st.paused, error: lastError,
      nextRetryAt: nextRetryAt || 0,
      account: p && p.account ? { email: p.account.email, name: p.account.name, picture: absPicture(p.account.picture) } : null,
      remote: p ? { enabled: remoteOn(), url: publicUrl(), hostname: (p.remote && p.remote.hostname) || '', error: (p.remote && p.remote.error) || '' } : null,
      pairedAt: (p && p.paired_at) || 0,
      tunnel: tunnel && p ? tunnel.status() : null,
      oidc: !!(p && p.oidc && p.oidc.client_id),
      code: code ? { state: code.state, user_code: code.state === 'pending' ? code.user_code : '', verification_uri: code.verification_uri || '',
        verification_uri_complete: code.verification_uri_complete || '', expires_at: code.expires_at || 0, error: code.error || '' } : null
    };
  }

  return {
    status, pair, report, publicUrl, connected,
    serverId: () => (connected() ? st.pairing.server_id : ''),
    oidc: () => (connected() && st.pairing.oidc && st.pairing.oidc.client_id && st.pairing.oidc.client_secret ? st.pairing.oidc : null),
    // Eieren og dem eieren har delt Torden med i Skjold Cloud.
    async members() {
      if (!connected()) return [];
      const res = await call('GET', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/members', undefined, basic());
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      return Array.isArray(res.data) ? res.data : Array.isArray(res.data.members) ? res.data.members : [];
    },
    // De andre serverne på kontoen i Skjold Cloud (GET /api/cloud/servers/<id>/naboer). kind: én type, flere med komma,
    // eller '' for alle. Gir [] hvis Skjold Cloud ikke svarer eller ikke har det ennå.
    async naboer(kind = KIND) {
      if (!connected()) return [];
      const res = await call('GET', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/naboer' + (kind ? '?kind=' + encodeURIComponent(kind) : ''), undefined, basic());
      if (res.status !== 200) return [];
      const l = Array.isArray(res.data) ? res.data : Array.isArray(res.data.servers) ? res.data.servers : [];
      return l.map(x => ({ ...x, id: x.server_id || x.id })).filter(x => x && x.id && x.id !== st.pairing.server_id).map(x => ({
        id: x.id, server_id: x.id, kind: String(x.kind || ''), name: String(x.name || x.navn || ''), navn: String(x.navn || x.name || ''), version: String(x.version || ''),
        urls: { remote: trim((x.urls || {}).remote), local: ((x.urls || {}).local || []).map(trim), tailscale: ((x.urls || {}).tailscale || []).map(trim) },
        sist_sett: x.sist_sett || null, online: x.online }));
    },
    // Kortlevd token fra Skjold Cloud til en annen server på kontoen (gjenbrukes til like før det går ut).
    tjenestetoken(til, scope) { return tokenHenter.hent(til, scope) },
    instanceId: () => st.instance_id,
    /** Kobler inn statussiden: felt({offentlig, lokal}) → {helse, oppdatering, oidc}; kommandoer(liste) fra svaret. */
    koble({ felt, kommandoer } = {}) { if (felt) statusKobling.felt = felt; if (kommandoer) statusKobling.kommandoer = kommandoer },
    /** Varsel til Skjold Cloud (POST /api/cloud/servers/<id>/varsel). → {status} (0 når den ikke er koblet) */
    async varsel({ nivå = 'info', tittel, tekst = '', lenke = '', til } = {}) {
      if (!connected()) return { status: 0 };
      const res = await call('POST', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/varsel',
        { nivå, tittel, ...(tekst ? { tekst } : {}), ...(lenke ? { lenke } : {}), ...(til ? { til } : {}) }, basic());
      return { status: res.status };
    },
    /** Resultatet av en kommando (POST /api/cloud/servers/<id>/kommando/<kid>). */
    async meldKommando(id, status, ekstra = {}) {
      if (!connected()) throw new Error('ikke koblet');
      const res = await call('POST', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/kommando/' + encodeURIComponent(id), { status, ...ekstra }, basic());
      if (res.status >= 400 || !res.status) throw new Error(errText(res, 'Skjold Cloud svarte ikke'));
      return res.data;
    },
    /** Lenke til en side her som Skjold Cloud godtar (Skjold-adressen, ellers hjemmenettet). */
    lenke: (sti = '/') => { const b = publicUrl() || localUrls()[0] || ''; return b ? b + sti : '' },
    onPaired: fn => onPairedFns.push(fn),
    account: () => (connected() && st.pairing.account) || null,
    issuer: () => trim((connected() && st.pairing.oidc && st.pairing.oidc.issuer) || cloudUrl()),
    /**
     * Tilbakeadressen for «Logg inn med Skjold» fra adressen nettleseren bruker (som webRedirect i drive/server/src/cloud.ts).
     * Er den ny, legges den til (høyst 10), og Skjold Cloud får beskjed med PUT før innloggingen starter.
     * Går ikke det, brukes Skjold-adressen, så innloggingen virker likevel.
     */
    async webRedirect(base) {
      base = trim(base);
      const cb = base + CALLBACK;
      if (!connected() || redirects().includes(cb)) return cb;
      let ok = false;
      if (/^https?:\/\/[^/?#\s]+$/i.test(base) && lokalAdresse(base)) {
        st.web_bases = [...new Set([...(st.web_bases || []), base])].slice(-10);
        save();
        ok = (await report().catch(() => ({ ok: false }))).ok;
      }
      return ok || !publicUrl() ? cb : publicUrl() + CALLBACK;
    },
    // Kobling med kode: Skjold Cloud gir en kode som eieren godkjenner på hjem.skjold-lab.com/koble.
    async startCode() {
      if (connected()) return status();
      const res = await call('POST', '/api/cloud/pair/start', { ...info(), instance_id: st.instance_id, remote: remoteReq() });
      const d = res.data || {};
      if (res.status !== 200 || !d.device_code) throw new Error(errText(res, 'Skjold Cloud ga ingen kode'));
      code = { state: 'pending', device_code: d.device_code, user_code: d.user_code || '', verification_uri: d.verification_uri || '',
        verification_uri_complete: d.verification_uri_complete || '', expires_at: Date.now() + (Number(d.expires_in) || 600) * 1000, interval: Math.max(1, Number(d.interval) || 3) };
      delete st.paused; save();
      schedulePoll();
      return status();
    },
    pollCode,
    cancelCode() { clearTimeout(codeTimer); code = null; return status() },
    // Ved oppstart: koblet → start tunnelen og meld fra om adressene. Ellers koble til hvis nøkkelen finnes.
    start() {
      // Koblet før Torden fikk «Logg inn med Skjold» (ingen innloggingsapp, eller adressen av): koble til på nytt
      // med nøkkelen, så adressen og innloggingen kommer på plass. Samme instans, så det blir samme server i Cloud.
      const mangler = connected() && key() && !st.login_repair && (!st.pairing.oidc || (!remoteOn() && remoteReq().enabled !== false));
      if (mangler) { st.login_repair = Date.now(); save(); return pair({ force: true }) }
      if (connected()) { syncTunnel(); report().catch(() => {}); hjerteslag(); return Promise.resolve(status()) }
      if (st.paused) return Promise.resolve(status());
      return pair();
    },
    // Ny nøkkel fra innstillingene. Torden beholder den gamle koblingen hvis den nye ikke virker.
    async setKey(k) {
      k = String(k || '').trim();
      if (!KEY_RE.test(k)) return { ok: false, status: 400, error: 'Nøkkelen skal starte med skk_.' };
      const changed = k !== key();
      st.key = k; delete st.paused;
      if (st.failed && st.failed.key !== hash(k)) delete st.failed;
      save();
      stopRetry(); attempt = 0;
      if (connected() && !changed) return { ok: true, status: status() };
      const s = await pair({ force: true });
      return { ok: s.state === 'koblet' || s.state === 'venter', status: s };
    },
    // Prøv igjen nå (knappen «Koble til»).
    async connect() {
      delete st.paused; save();
      stopRetry(); attempt = 0;
      return pair();
    },
    // Koble fra: fjern serveren i Skjold Cloud (om mulig), stopp tunnelen og slett hemmelighetene.
    // Torden kobler seg ikke til igjen av seg selv før noen trykker «Koble til» eller legger inn en ny nøkkel.
    async disconnect() {
      stopRetry(); attempt = 0;
      let cloudError = '';
      if (connected()) {
        const res = await call('DELETE', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id), undefined, basic());
        if (![200, 204, 401, 404].includes(res.status)) cloudError = errText(res, 'Skjold Cloud svarte ikke');
      }
      delete st.pairing; delete st.key; delete st.failed;
      tokenHenter.tøm();
      st.paused = true;
      save();
      tunnel && tunnel.stop();
      state = 'av'; lastError = '';
      log('Koblet fra Skjold Cloud.');
      return { ok: true, cloudError, status: status() };
    },
    stop() { stopRetry(); clearTimeout(codeTimer); clearInterval(slagTimer); slagTimer = null; tunnel && tunnel.stop() }
  };
}

module.exports = { createCloud, createTunnel, findBin, lanIp, newInstanceId, lokalAdresse, KIND, CLOUD_URL, CALLBACK };
