// Skjold Cloud: automatisk kobling med SKJOLD_CLOUD_KEY og Skjold-adressen via Cloudflare-tunnel.
// Hemmelighetene (nøkkelen, server_secret og tunnel-tokenet) ligger bare i <data>/cloud.json på serveren.
// De sendes aldri til nettleseren og skrives aldri til logg.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn: nodeSpawn } = require('child_process');

const KIND = 'skjold-stack';
const CLOUD_URL = '';
const trim = u => String(u || '').replace(/\/+$/, '');
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const CALLBACK = '/api/auth/skjold/callback';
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

// Stack per bolig: nettet en adresse hører til, i CIDR-form (192.168.1.20 og /24 → 192.168.1.0/24).
function nettAv(ip, bits) {
  const n = ip.split('.').reduce((a, x) => a * 256 + (+x), 0), blokk = 2 ** (32 - bits);
  const v = Math.floor(n / blokk) * blokk;
  return [24, 16, 8, 0].map(s => Math.floor(v / 2 ** s) % 256).join('.') + '/' + bits;
}
// Docker-nettene (172.17–31), Tailscale (100.64/10), link-local og localhost er ikke boligens nett.
const ikkeBoligNett = ip => /^(127\.|169\.254\.|172\.(1[7-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);
// Boligens lokale nett: IPv4-nettene på maskinen, og /24 rundt vertsmaskinen (DOCKER_HOST_IP) når Stack kjører i Docker.
function lokaleNett(verter = [], grensesnitt = os.networkInterfaces()) {
  const ut = [];
  for (const list of Object.values(grensesnitt))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && a.cidr && !ikkeBoligNett(a.address)) ut.push(nettAv(a.address, +a.cidr.split('/')[1]));
  for (const h of verter) if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h || '') && !ikkeBoligNett(h)) ut.push(nettAv(h, 24));
  return [...new Set(ut)].slice(0, 8);
}
const { gyldigNett } = require('./bolig');
const STED_NAVN = { hjem: 'Hjemme', hytta: 'Hytta' };

// Finner cloudflared i PATH (eller CLOUDFLARED_BIN). Mangler den, kjører Stack uten tunnel.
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
  version = '', port = 7575, retryMs = 30000, retryMaxMs = 30 * 60000, localHost = () => '', reserve = false, sted = '',
  hjerteslagMs = 5 * 60000, grensesnitt } = {}) {
  // reserve: Stack kjører som reserve på hytta med en kopi av data-mappa. Koblingen (og tunnelen) i kopien brukes som den er:
  // ingen ny kobling og ingen nye adresser til Skjold Cloud (de ville overskrevet adressene hjemme).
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

  let busy = null, retryTimer = null, attempt = 0, nextRetryAt = 0, state = connected() ? 'koblet' : 'av', lastError = '';
  if (!connected() && st.failed && st.failed.key === hash(key())) { state = 'ugyldig'; lastError = st.failed.error }

  const localUrls = () => {
    const out = [], own = String(env.SKJOLD_LOCAL_URL || '').trim(), host = localHost() || lanIp();
    for (const u of [own, host && 'http://' + host + ':' + port]) if (u && /^https?:\/\//.test(u) && !out.includes(trim(u))) out.push(trim(u));
    return out;
  };
  // Skjold-adressen (tunnel ut på nett) er på som standard. Alt som kommer via den, krever «Logg inn med Skjold»
  // (skjold-login.js), og bare eieren og dem eieren har delt Stack med, slipper inn. SKJOLD_CLOUD_REMOTE=av slår den av.
  const remoteReq = () => (/^(0|av|nei|false|off)$/i.test(env.SKJOLD_CLOUD_REMOTE || '')
    ? { enabled: false } : { name: String(env.SKJOLD_CLOUD_REMOTE_NAME || 'stack').toLowerCase() });
  // Skjold Cloud lager innloggingsappen bare når serveren oppgir en redirect-URI, og legger selv til den for
  // Skjold-adressen (https://<navn>.skjold-lab.com/api/auth/skjold/callback).
  // Adressene folk har åpnet Stack på hjemmenettet med (http://192.168.1.20:7575 …) og logget inn fra. Lagres, så
  // innloggingen virker uten at noen må sette SKJOLD_LOCAL_URL.
  const brukteAdresser = () => (Array.isArray(st.lokale) ? st.lokale : []);
  const redirects = () => [...new Set([ ...(publicUrl() ? [publicUrl() + CALLBACK] : []), (localUrls()[0] || 'http://127.0.0.1:' + port) + CALLBACK,
    ...brukteAdresser().map(u => u + CALLBACK)])].slice(0, 10);
  const name = () => String(env.SKJOLD_CLOUD_NAME || 'Skjold Stack').slice(0, 60);
  // Stack per bolig: navnet fra innstillingene, så STACK_BOLIG, så stedet (SKJOLD_RESERVE_STED: hjem → «Hjemme», hytta → «Hytta»).
  // Nettene fra innstillingene, så STACK_BOLIG_NETT (kommaseparert CIDR), ellers finner Stack dem selv.
  const boligNavn = () => String(st.boligNavn || env.STACK_BOLIG || STED_NAVN[sted] || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const boligNett = () => {
    const egne = Array.isArray(st.boligNett) && st.boligNett.length ? st.boligNett : String(env.STACK_BOLIG_NETT || '').split(/[,\s]+/).filter(Boolean);
    return (egne.length ? egne.filter(n => gyldigNett(n)) : lokaleNett([localHost()], grensesnitt)).slice(0, 8);
  };
  const boligKilde = () => (st.boligNavn ? 'innstillinger' : env.STACK_BOLIG ? 'env' : STED_NAVN[sted] ? 'sted' : '');
  const boligInn = () => ({ navn: boligNavn(), nett: boligNett() });
  let boligerCache = null;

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

  // Kobler til med nøkkelen. force: koble på nytt selv om Stack er koblet (ny nøkkel).
  function pair({ force = false } = {}) {
    if (busy) return busy;
    busy = (async () => {
      const k = key();
      if (reserve) { state = connected() ? 'koblet' : 'av'; return status() }
      if (!k) { state = connected() ? 'koblet' : 'av'; return status() }
      if (connected() && !force) return status();
      if (st.failed && st.failed.key === hash(k)) { state = 'ugyldig'; lastError = st.failed.error; return status() }
      state = 'kobler';
      const res = await call('POST', '/api/cloud/pair/auto', {
        kind: KIND, name: name(), version, port, upstream: '127.0.0.1',
        urls: { remote: '', local: localUrls() }, redirect_uris: redirects(), instance_id: st.instance_id, remote: remoteReq(), bolig: boligInn()
      }, { authorization: 'Bearer ' + k });
      const d = res.data || {};
      if (res.status === 200 && d.server_id && d.server_secret) {
        stopRetry(); attempt = 0;
        const rem = d.remote || {};
        st.pairing = {
          server_id: d.server_id, server_secret: d.server_secret, oidc: d.oidc || null,
          account: d.account ? { sub: d.account.sub || '', email: d.account.email || '', name: d.account.name || '', picture: d.account.picture || '' } : null,
          remote: rem.enabled ? { enabled: true, hostname: rem.hostname || '', url: trim(rem.url), tunnel_id: rem.tunnel_id || '' } : { enabled: false, error: rem.error || '' },
          tunnel_token: rem.enabled && rem.tunnel_token ? rem.tunnel_token : '',
          auto: true, paired_at: Date.now(), cloud_url: cloudUrl()
        };
        delete st.failed; delete st.paused;
        save();
        state = 'koblet'; lastError = '';
        log('Koblet til Skjold Cloud' + (st.pairing.account && st.pairing.account.email ? ' som ' + st.pairing.account.email : '') + '.');
        syncTunnel();
        hjerteslag();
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
  // kommandoer(liste) får «Oppdater»/«Rull tilbake» fra svaret. Settes med koble() når resten av Stack er klar.
  const statusKobling = { felt: null, kommandoer: null };
  async function ekstraFelt() {
    if (!statusKobling.felt) return {};
    try { return (await statusKobling.felt({ offentlig: publicUrl(), lokal: localUrls()[0] || '' })) || {} }
    catch (e) { log('Fant ikke statusfeltene til hjerteslaget: ' + e.message); return {} }
  }
  // Oppdaterer navn, versjon, adresser og boligen i Skjold Cloud (ved oppstart og som hjerteslag hvert 5. minutt).
  // Skjold Cloud lagrer boligens offentlige IP fra hjerteslaget, og svarer med boligens id og navn.
  // Hjerteslaget har også helse (diskene), oppdatering og oidc (felles utlogging) når de finnes.
  async function report() {
    if (!connected()) return { ok: false };
    const grunn = { name: name(), version, port, upstream: '127.0.0.1', urls: { remote: publicUrl(), local: localUrls() }, redirect_uris: redirects(), bolig: boligInn() };
    const ekstra = await ekstraFelt();
    const sti = '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id);
    let res = await call('PUT', sti, { ...grunn, ...ekstra }, basic());
    // En eldre Skjold Cloud (eller et felt den ikke godtar) skal ikke stoppe hjerteslaget: send uten de nye feltene.
    if (res.status === 400 && Object.keys(ekstra).length) {
      log('Skjold Cloud avviste statusfeltene (' + errText(res, 'HTTP 400') + '). Sender hjerteslaget uten dem.');
      res = await call('PUT', sti, grunn, basic());
    }
    if (res.status === 200 && Array.isArray(res.data.kommandoer) && res.data.kommandoer.length && statusKobling.kommandoer) statusKobling.kommandoer(res.data.kommandoer);
    if (res.status === 401) log('Skjold Cloud kjenner ikke igjen denne serveren lenger. Trykk «Koble fra» og koble til på nytt.');
    const b = res.status === 200 && res.data && res.data.bolig;
    if (b && b.id && (!st.boligCloud || st.boligCloud.id !== b.id || st.boligCloud.navn !== b.navn)) { st.boligCloud = { id: String(b.id), navn: String(b.navn || '') }; save() }
    return { ok: res.status === 200, status: res.status };
  }
  // Hjerteslaget holder boligens offentlige IP fersk i Skjold Cloud. Ikke i reserve-modus: kopien på hytta er ikke en egen bolig.
  let slagTimer = null;
  function hjerteslag() {
    if (reserve || slagTimer || !hjerteslagMs) return;
    report().catch(() => {});
    slagTimer = setInterval(() => { if (connected()) report().catch(() => {}) }, hjerteslagMs);
    slagTimer.unref && slagTimer.unref();
  }
  // forslag: nettene Stack finner selv (maskinens nettverkskort og DOCKER_HOST_IP), til innstillingene.
  const bolig = () => ({ navn: (st.boligCloud && st.boligCloud.navn) || boligNavn(), lokaltNavn: boligNavn(), kilde: boligKilde(), nett: boligNett(),
    egneNett: Array.isArray(st.boligNett) && st.boligNett.length > 0, forslag: lokaleNett([localHost()], grensesnitt),
    id: connected() && st.boligCloud ? st.boligCloud.id : '' });

  function status() {
    const p = connected() ? st.pairing : null;
    return {
      state, connected: !!p, auto: !!(p && p.auto), cloudUrl: (p && p.cloud_url) || cloudUrl(),
      hasKey: !!key(), keySource: keySource(), paused: !!st.paused, error: lastError,
      nextRetryAt: nextRetryAt || 0,
      account: p && p.account ? { email: p.account.email, name: p.account.name, picture: p.account.picture } : null,
      remote: p ? { enabled: remoteOn(), url: publicUrl(), hostname: (p.remote && p.remote.hostname) || '', error: (p.remote && p.remote.error) || '' } : null,
      pairedAt: (p && p.paired_at) || 0,
      tunnel: tunnel && p ? tunnel.status() : null,
      bolig: bolig(), reserve: !!reserve
    };
  }

  return {
    status, pair, report, publicUrl, connected,
    serverId: () => (connected() ? st.pairing.server_id : ''),
    oidc: () => (connected() && st.pairing.oidc && st.pairing.oidc.client_id && st.pairing.oidc.client_secret ? st.pairing.oidc : null),
    // Eieren og dem eieren har delt Stack med i Skjold Cloud.
    async members() {
      if (!connected()) return [];
      const res = await call('GET', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/members', undefined, basic());
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      return Array.isArray(res.data) ? res.data : Array.isArray(res.data.members) ? res.data.members : [];
    },
    instanceId: () => st.instance_id,
    /** Kobler inn statussiden: felt({offentlig, lokal}) → {helse, oppdatering, oidc}; kommandoer(liste) fra svaret. */
    koble({ felt, kommandoer } = {}) { if (felt) statusKobling.felt = felt; if (kommandoer) statusKobling.kommandoer = kommandoer },
    /** Varsel til Skjold Cloud (POST /api/cloud/servers/<id>/varsel). Ikke i reserve-modus. → {status} */
    async varsel({ nivå = 'info', tittel, tekst = '', lenke = '', til } = {}) {
      if (!connected() || reserve) return { status: 0 };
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
    /** Lenke til en side i Stack som Skjold Cloud godtar (Skjold-adressen, ellers hjemmenettet). */
    lenke: (sti = '/') => { const b = publicUrl() || localUrls()[0] || ''; return b ? b + sti : '' },
    bolig,
    /** Gi boligen navn (og evt. egne nett) i innstillingene. Tomt navn bruker STACK_BOLIG/STED igjen. Meldes til Skjold Cloud med en gang. */
    async setBolig({ navn, nett } = {}) {
      if (navn !== undefined) {
        const n = String(navn || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (n) st.boligNavn = n; else delete st.boligNavn;
      }
      if (nett !== undefined) {
        const l = (Array.isArray(nett) ? nett : String(nett || '').split(/[,\s]+/)).map(x => String(x).trim()).filter(Boolean);
        if (l.some(x => !gyldigNett(x))) return { ok: false, status: 400, error: 'Skriv nettene som CIDR, f.eks. 192.168.1.0/24.' };
        if (l.length) st.boligNett = l.slice(0, 8); else delete st.boligNett;
      }
      if (st.boligCloud && navn !== undefined) st.boligCloud.navn = boligNavn() || st.boligCloud.navn;
      save(); boligerCache = null;
      if (connected() && !reserve) { const r = await report(); if (!r.ok) log('Fikk ikke meldt boligen til Skjold Cloud (HTTP ' + (r.status || 0) + ').') }
      return { ok: true, status: status() };
    },
    /** Boligene (Stack-ene) på kontoen, fra Skjold Cloud: { boliger, denne, velger }. Huskes i 30 s. */
    async boliger() {
      if (!connected()) return { boliger: [], denne: '', velger: '' };
      if (boligerCache && Date.now() - boligerCache.t < 30000) return boligerCache.d;
      const res = await call('GET', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id) + '/boliger', undefined, basic());
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      const d = { boliger: Array.isArray(res.data.boliger) ? res.data.boliger : [], denne: String(res.data.denne || ''), velger: String(res.data.velger || '') };
      boligerCache = { t: Date.now(), d };
      return d;
    },
    /** Kontoen Stack er koblet til Skjold Cloud med: { sub, email, name } eller null. */
    eier: () => (connected() && st.pairing.account ? { sub: st.pairing.account.sub || '', email: st.pairing.account.email || '', name: st.pairing.account.name || '', picture: st.pairing.account.picture || '' } : null),
    /** Legg til en adresse på hjemmenettet som innloggingen kan komme tilbake til. Gir true når Skjold Cloud kjenner den. */
    async leggTilAdresse(origin) {
      const o = trim(origin);
      if (!connected() || !/^https?:\/\/[^/]+$/.test(o)) return false;
      if (redirects().includes(o + CALLBACK)) return true;
      if (reserve) return false;
      st.lokale = [o, ...brukteAdresser().filter(x => x !== o)].slice(0, 5); save();
      const r = await report();
      if (!r.ok) log('Fikk ikke meldt adressen ' + o + ' til Skjold Cloud (HTTP ' + (r.status || 0) + ').');
      return r.ok;
    },
    // Ved oppstart: koblet → start tunnelen og meld fra om adressene. Ellers koble til hvis nøkkelen finnes.
    start() {
      // Koblet før Stack fikk «Logg inn med Skjold» (ingen innloggingsapp, eller adressen av): koble til på nytt
      // med nøkkelen, så adressen og innloggingen kommer på plass. Samme instans, så det blir samme server i Cloud.
      if (reserve) { if (connected()) syncTunnel(); else log('Reserve-modus uten kobling i kopien: kobler ikke til herfra.'); return Promise.resolve(status()) }
      const mangler = connected() && key() && !st.login_repair && (!st.pairing.oidc || (!remoteOn() && remoteReq().enabled !== false));
      if (mangler) { st.login_repair = Date.now(); save(); return pair({ force: true }) }
      if (connected()) { syncTunnel(); hjerteslag(); return Promise.resolve(status()) }
      if (st.paused) return Promise.resolve(status());
      return pair();
    },
    // Ny nøkkel fra innstillingene. Stack beholder den gamle koblingen hvis den nye ikke virker.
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
    // Stack kobler seg ikke til igjen av seg selv før noen trykker «Koble til» eller legger inn en ny nøkkel.
    async disconnect() {
      stopRetry(); attempt = 0;
      let cloudError = '';
      if (connected()) {
        const res = await call('DELETE', '/api/cloud/servers/' + encodeURIComponent(st.pairing.server_id), undefined, basic());
        if (![200, 204, 401, 404].includes(res.status)) cloudError = errText(res, 'Skjold Cloud svarte ikke');
      }
      delete st.pairing; delete st.key; delete st.failed;
      st.paused = true;
      save();
      tunnel && tunnel.stop();
      state = 'av'; lastError = '';
      log('Koblet fra Skjold Cloud.');
      return { ok: true, cloudError, status: status() };
    },
    // Koblingen for appvelgeren (naboene på samme konto). Brukes bare på serveren; sendes aldri til nettleseren.
    kobling() { return connected() ? { url: st.pairing.cloud_url || cloudUrl(), server_id: st.pairing.server_id, server_secret: st.pairing.server_secret } : null },
    stop() { stopRetry(); clearInterval(slagTimer); slagTimer = null; tunnel && tunnel.stop() }
  };
}

// Forslag til flis for Skjold Cloud (vises under «finn nye tjenester» når Stack er koblet).
function cloudTile(cloud) {
  const s = cloud.status();
  if (!s.connected) return null;
  return { key: 'skjold-cloud', name: 'Skjold Cloud', url: s.cloudUrl, icon: '/icons/skjold-cloud.svg', source: 'skjold',
    where: 'Skjold Cloud' + (s.account && s.account.email ? ' · ' + s.account.email : '') };
}

// API for innstillingene. Svarene har aldri hemmeligheter i seg.
//   GET    /api/cloud          status
//   PUT    /api/cloud/key      {key} – legg inn eller bytt nøkkelen, og koble til
//   POST   /api/cloud/connect  prøv å koble til nå
//   DELETE /api/cloud          koble fra
//   PUT    /api/cloud/bolig    {navn, nett?} – gi boligen navn (Stack per bolig)
function createRoutes(cloud) {
  const send = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)) };
  const readBody = req => new Promise((resolve, reject) => {
    const c = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > 10000) { reject(new Error('for stor')); req.destroy() } else c.push(d) });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(c).toString() || '{}')) } catch (e) { resolve({}) } });
    req.on('error', reject);
  });
  return async function handle(req, res, p) {
    if (p !== '/api/cloud' && !p.startsWith('/api/cloud/')) return false;
    if (p === '/api/cloud' && req.method === 'GET') return send(res, 200, cloud.status()), true;
    // Endringer bare fra Stack selv: andre nettsider skal ikke kunne bytte nøkkelen.
    const origin = req.headers.origin;
    if (origin) { let h = ''; try { h = new URL(origin).host } catch (e) { /* ugyldig */ } if (h !== req.headers.host) return send(res, 403, { error: 'Ikke tillatt' }), true }
    if (p === '/api/cloud' && req.method === 'DELETE') { const r = await cloud.disconnect(); return send(res, 200, r), true }
    if (p === '/api/cloud/connect' && req.method === 'POST') return send(res, 200, await cloud.connect()), true;
    if (p === '/api/cloud/bolig' && req.method === 'PUT') {
      if (!/^application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'Bruk application/json' }), true;
      let b; try { b = await readBody(req) } catch (e) { return send(res, 413, { error: 'For stor forespørsel' }), true }
      const r = await cloud.setBolig({ navn: b.navn, nett: b.nett });
      if (r.error) return send(res, r.status || 400, { error: r.error }), true;
      return send(res, 200, r.status), true;
    }
    if (p === '/api/cloud/key' && req.method === 'PUT') {
      if (!/^application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'Bruk application/json' }), true;
      let b; try { b = await readBody(req) } catch (e) { return send(res, 413, { error: 'For stor forespørsel' }), true }
      const r = await cloud.setKey(b.key);
      if (r.error) return send(res, r.status || 400, { error: r.error }), true;
      return send(res, 200, r.status), true;
    }
    return send(res, 404, { error: 'finnes ikke' }), true;
  };
}

module.exports = { createCloud, createTunnel, createRoutes, cloudTile, findBin, lanIp, newInstanceId, lokaleNett, nettAv, KIND, CLOUD_URL };
