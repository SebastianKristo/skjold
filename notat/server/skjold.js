import crypto from 'node:crypto';
import os from 'node:os';
import { spawn as nodeSpawn } from 'node:child_process';

// Automatisk kobling til Skjold Cloud med en koblingsnøkkel (SKJOLD_CLOUD_KEY).
// Etter koblingen får Notat en offentlig adresse (tunnel med cloudflared), «Logg inn med Skjold» (OIDC)
// og medlemslisten fra Skjold Cloud. Hemmelighetene i svaret lagres kryptert i settings-tabellen
// og sendes aldri til nettleseren eller til loggen.

export const KIND = 'skjold-notat';
export const CALLBACK = '/api/auth/skjold/callback';
const MEMBERS_EVERY_MS = 60 * 60 * 1000;   // medlemmer synkes hver time
export const HEARTBEAT_MS = 4 * 60 * 1000;  // hjerteslag: Cloud regner Notat som nede etter 10 minutter uten

// Ventetid før nytt forsøk: 30 s, 1 min, 2 min … maks 30 min.
export const pairDelay = n => Math.min(30 * 2 ** n, 1800) * 1000;
// Ventetid før cloudflared startes på nytt: 1, 2, 4 … maks 60 s.
export const tunnelDelay = n => Math.min(2 ** n, 60) * 1000;

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const newInstanceId = () => Array.from({ length: 32 }, () => ALNUM[crypto.randomInt(ALNUM.length)]).join('');
const fingerprint = key => crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);

export function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '127.0.0.1';
}

// Lagring i settings-tabellen. Nøkkelen og svaret krypteres med MARG_SECRET.
const SECRET_KEYS = new Set(['skjold_key', 'skjold_pairing']);
export function dbStore(db, { encrypt, decrypt }) {
  return {
    async get(k) { const v = (await db.query('SELECT value FROM settings WHERE key=$1', [k])).rows[0]?.value; return v == null ? null : SECRET_KEYS.has(k) ? decrypt(v) : v; },
    async set(k, v) { await db.query('INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, SECRET_KEYS.has(k) ? encrypt(v) : v]); },
    async del(k) { await db.query('DELETE FROM settings WHERE key=$1', [k]); }
  };
}
export function memoryStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { data: m, async get(k) { return m.has(k) ? m.get(k) : null; }, async set(k, v) { m.set(k, v); }, async del(k) { m.delete(k); } };
}

// Medlemmer fra Skjold Cloud blir brukere i Notat. Finnes e-posten, kobles kontoen til medlemmet.
export function dbMembers(db, hash) {
  return {
    async sync(list) {
      let created = 0, linked = 0;
      for (const m of list) {
        const email = String(m.email || '').toLowerCase().trim(); if (!email) continue;
        // Finn brukeren først på skjold_sub, så på e-post.
        const u = (m.sub && (await db.query('SELECT id FROM users WHERE skjold_sub=$1', [String(m.sub)])).rows[0]) || (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0];
        // Eieren av koblingen blir administrator. Andre beholder rollen de har.
        if (u) { await db.query(`UPDATE users SET name=coalesce($2, name), picture=$3, skjold_sub=coalesce($4, skjold_sub)${m.role === 'owner' ? ", role='admin'" : ''} WHERE id=$1`, [u.id, m.name || null, m.picture || null, m.sub || null]); linked++; }
        else {
          await db.query('INSERT INTO users(email, pw_hash, role, name, picture, skjold_sub) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (email) DO NOTHING',
            [email, hash(crypto.randomBytes(24).toString('hex')), m.role === 'owner' ? 'admin' : m.role === 'guest' ? 'guest' : 'member', m.name || null, m.picture || null, m.sub || null]);
          created++;
        }
      }
      return { created, linked };
    }
  };
}

export function createSkjoldCloud({
  store, members, env = process.env, name = () => 'Skjold Notat', version = '1.0.0', publicUrlSetting = () => '',
  log = console, spawn = nodeSpawn, fetch = globalThis.fetch, delays = { pair: pairDelay, tunnel: tunnelDelay },
  // Statusside, varsler og oppdateringer (cloud.js): ekstra felt i hjerteslaget og svaret på det.
  // pairFields(base) gir feltene i pair/auto (oidc-adressene), extra(base) feltene i hjerteslaget.
  pairFields = () => ({}), extra = async () => ({}), onReply = () => {}, heartbeatMs = HEARTBEAT_MS
}) {
  const cloud = () => (env.SKJOLD_CLOUD_URL || 'https://hjem.skjold-lab.com').replace(/\/$/, '');
  const PORT = 80;
  const upstream = () => env.SKJOLD_CLOUD_UPSTREAM || 'skjold-notat';
  const localUrl = () => `http://${lanIp()}:${PORT}`;

  let instanceId = null, pairing = null, storedKey = '', paused = false, error = null;
  let retryTimer = null, retryAt = null, attempt = 0, pairing_now = null;
  let memberTimer = null, beatTimer = null, memberEmails = new Set(), memberInfo = { count: 0, at: null, error: '' };
  const tunnel = { proc: null, timer: null, restarts: 0, stopped: true, startedAt: 0, running: false };

  const currentKey = () => storedKey || env.SKJOLD_CLOUD_KEY || '';
  const keySource = () => storedKey ? 'innstillinger' : env.SKJOLD_CLOUD_KEY ? 'miljø' : '';
  const remoteUrl = () => pairing?.remote?.enabled && pairing.remote.url ? String(pairing.remote.url).replace(/\/$/, '') : '';
  const basic = () => 'Basic ' + Buffer.from(`${pairing.server_id}:${pairing.server_secret}`).toString('base64');
  const redirectUris = () => [...new Set([remoteUrl(), (publicUrlSetting() || '').replace(/\/$/, ''), localUrl()].filter(Boolean))].map(b => b + CALLBACK);
  // Adressen Cloud og nettleserne bruker til Notat: tunnelen, så «Offentlig adresse», så den lokale.
  const baseUrl = () => remoteUrl() || (publicUrlSetting() || '').replace(/\/$/, '') || localUrl();
  const describe = () => ({ name: name(), version, port: PORT, upstream: upstream(), urls: { remote: remoteUrl(), local: [localUrl()] }, redirect_uris: redirectUris() });

  async function saveError(e) { error = e; if (e) await store.set('skjold_error', JSON.stringify(e)); else await store.del('skjold_error'); }

  async function init() {
    instanceId = await store.get('skjold_instance_id');
    if (!/^[A-Za-z0-9]{32}$/.test(instanceId || '')) { instanceId = newInstanceId(); await store.set('skjold_instance_id', instanceId); }
    storedKey = (await store.get('skjold_key')) || '';
    paused = (await store.get('skjold_paused')) === 'true';
    try { error = JSON.parse((await store.get('skjold_error')) || 'null'); } catch { error = null; }
    try { pairing = JSON.parse((await store.get('skjold_pairing')) || 'null'); } catch { pairing = null; }
    if (pairing) { await afterPaired(); return; }
    await maybePair();
  }

  async function maybePair() {
    if (pairing) return;
    const key = currentKey(); if (!key) return;
    if (paused && !storedKey) return;   // koblet fra i appen; nøkkelen fra miljøet brukes ikke før en admin legger inn en ny
    if (error?.code === 'invalid_client' && error.key === fingerprint(key)) {
      log.error('Skjold Cloud: koblingsnøkkelen er ugyldig. Lag en ny nøkkel i Skjold Cloud og bytt SKJOLD_CLOUD_KEY.');
      return;
    }
    await pair();
  }

  function scheduleRetry(message) {
    const ms = delays.pair(attempt++);
    retryAt = new Date(Date.now() + ms).toISOString();
    error = { code: 'retry', message };
    log.warn(`Skjold Cloud: ${message}. Prøver igjen om ${Math.round(ms / 1000)} s.`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { retryTimer = null; pair().catch(e => log.error('Skjold Cloud:', e.message)); }, ms);
    retryTimer.unref?.();
  }

  async function pair() {
    if (pairing) return;
    if (pairing_now) return pairing_now;
    pairing_now = (async () => {
      clearTimeout(retryTimer); retryTimer = null; retryAt = null;
      const key = currentKey(); if (!key) return;
      let r;
      try {
        r = await fetch(cloud() + '/api/cloud/pair/auto', {
          method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: KIND, ...describe(), ...pairFields(baseUrl()), instance_id: instanceId }), signal: AbortSignal.timeout(20000)
        });
      } catch { return scheduleRetry('Fikk ikke kontakt med Skjold Cloud'); }
      if (r.status === 429 || r.status >= 500) return scheduleRetry(`Skjold Cloud svarte ${r.status}`);
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) {
        log.error('Skjold Cloud: koblingsnøkkelen er ugyldig (invalid_client). Lag en ny nøkkel i Skjold Cloud.');
        return saveError({ code: 'invalid_client', message: 'Koblingsnøkkelen er ugyldig. Lag en ny nøkkel i Skjold Cloud og legg den inn her.', key: fingerprint(key) });
      }
      if (!r.ok || !j.server_id || !j.server_secret) {
        log.error(`Skjold Cloud: koblingen feilet (${r.status}).`);
        return saveError({ code: 'failed', message: `Koblingen feilet (${r.status}${j.error ? ': ' + j.error : ''}).`, key: fingerprint(key) });
      }
      attempt = 0;
      pairing = { ...j, auto: true, source: keySource(), paired_at: new Date().toISOString() };
      await store.set('skjold_pairing', JSON.stringify(pairing));
      await saveError(null);
      log.log(`Skjold Cloud: koblet til som ${j.account?.email || 'ukjent konto'}${remoteUrl() ? ' · ' + remoteUrl() : ''}.`);
      await afterPaired();
    })().finally(() => { pairing_now = null; });
    return pairing_now;
  }

  async function afterPaired() {
    if (pairing.remote?.tunnel_token) startTunnel();
    update().catch(() => {});
    syncMembers().catch(() => {});
    clearInterval(memberTimer);
    memberTimer = setInterval(() => syncMembers().catch(() => {}), MEMBERS_EVERY_MS); memberTimer.unref?.();
    clearInterval(beatTimer);
    beatTimer = setInterval(() => update().catch(() => {}), heartbeatMs); beatTimer.unref?.();
  }

  // Hjerteslaget: navn, versjon og adresser ved oppstart og hvert 4. minutt, med helse, oppdatering og oidc-adresser.
  // Kommandoene i svaret (Oppdater) går til onReply.
  let beatFails = 0;
  async function update() {
    if (!pairing) return;
    let more = {};
    try { more = (await extra(baseUrl())) || {}; } catch (e) { log.warn('Skjold Cloud: fikk ikke laget status:', e.message); }
    try {
      const r = await fetch(`${cloud()}/api/cloud/servers/${encodeURIComponent(pairing.server_id)}`, {
        method: 'PUT', headers: { Authorization: basic(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ...describe(), ...more }), signal: AbortSignal.timeout(20000)
      });
      if (!r.ok) { if (beatFails++ % 15 === 0) log.warn(`Skjold Cloud: hjerteslaget feilet (${r.status}).`); return false; }
      beatFails = 0;
      const j = await r.json().catch(() => ({}));
      try { onReply(j); } catch (e) { log.warn('Skjold Cloud:', e.message); }
      return true;
    } catch { if (beatFails++ % 15 === 0) log.warn('Skjold Cloud: fikk ikke sendt hjerteslag.'); return false; }
  }

  // Kall til Skjold Cloud for denne serveren (Basic). sti er etter /api/cloud/servers/<id>, f.eks. /varsel.
  async function kall(metode, sti, kropp) {
    if (!pairing) throw new Error('Ikke koblet til Skjold Cloud');
    const r = await fetch(`${cloud()}/api/cloud/servers/${encodeURIComponent(pairing.server_id)}${sti}`, {
      method: metode, headers: { Authorization: basic(), 'Content-Type': 'application/json' }, body: kropp === undefined ? undefined : JSON.stringify(kropp), signal: AbortSignal.timeout(20000)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || `Skjold Cloud svarte ${r.status}`), { status: r.status });
    return j;
  }

  async function syncMembers() {
    if (!pairing) return null;
    try {
      const r = await fetch(`${cloud()}/api/cloud/servers/${encodeURIComponent(pairing.server_id)}/members`, { headers: { Authorization: basic() }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`svarte ${r.status}`);
      const j = await r.json(), list = (Array.isArray(j) ? j : j.members || []).filter(m => m && m.email);
      // Eieren først: på en tom server blir første konto administrator.
      const owner = pairing.account?.email ? [{ ...pairing.account, role: 'owner' }] : [];
      const all = [...owner, ...list.filter(m => m.email.toLowerCase() !== owner[0]?.email?.toLowerCase())];
      const out = await members.sync(all);
      memberEmails = new Set(all.map(m => m.email.toLowerCase().trim()));
      memberInfo = { count: all.length, at: new Date().toISOString(), error: '' };
      return out;
    } catch (e) { memberInfo = { ...memberInfo, error: e.message }; log.warn('Skjold Cloud: medlemssynk feilet:', e.message); return null; }
  }

  // ---------- Tunnel ----------
  function startTunnel() {
    const token = pairing?.remote?.tunnel_token;
    if (!token || tunnel.proc) return;
    tunnel.stopped = false; clearTimeout(tunnel.timer);
    let ended = false;
    const end = why => {
      if (ended) return; ended = true;
      tunnel.proc = null; tunnel.running = false;
      if (tunnel.stopped) return;
      if (Date.now() - tunnel.startedAt > 60000) tunnel.restarts = 0;
      const ms = delays.tunnel(tunnel.restarts++);
      log.warn(`Skjold Cloud: tunnelen stoppet (${why}). Starter på nytt om ${Math.round(ms / 1000)} s.`);
      tunnel.timer = setTimeout(startTunnel, ms); tunnel.timer.unref?.();
    };
    tunnel.startedAt = Date.now();
    // Tokenet går i miljøet (TUNNEL_TOKEN), aldri som argument.
    const p = spawn(env.CLOUDFLARED_BIN || 'cloudflared', ['tunnel', '--no-autoupdate', 'run'], { env: { ...env, TUNNEL_TOKEN: token }, stdio: ['ignore', 'pipe', 'pipe'] });
    tunnel.proc = p; tunnel.running = true;
    const out = d => String(d).split('\n').filter(Boolean).forEach(l => log.log('[cloudflared] ' + (token.length >= 8 ? l.replaceAll(token, '***') : l)));
    p.stdout?.on('data', out); p.stderr?.on('data', out);
    p.on('error', e => end(e.code || e.message));
    p.on('exit', (code, sig) => end(sig || `kode ${code}`));
  }
  function stopTunnel() {
    tunnel.stopped = true; clearTimeout(tunnel.timer); tunnel.timer = null;
    if (tunnel.proc) { try { tunnel.proc.kill('SIGTERM'); } catch {} }
    tunnel.proc = null; tunnel.running = false; tunnel.restarts = 0;
  }

  // ---------- Fra admin-siden ----------
  async function setKey(key) {
    key = String(key || '').trim();
    if (!key) throw Object.assign(new Error('Skriv inn koblingsnøkkelen'), { code: 400 });
    if (!key.startsWith('skk_')) throw Object.assign(new Error('Koblingsnøkkelen starter med skk_'), { code: 400 });
    if (pairing) throw Object.assign(new Error('Notat er allerede koblet til Skjold Cloud. Koble fra først.'), { code: 409 });
    storedKey = key; await store.set('skjold_key', key);
    paused = false; await store.del('skjold_paused');
    attempt = 0; await saveError(null);
    await pair();
    return status();
  }

  async function disconnect() {
    stopTunnel(); clearInterval(memberTimer); memberTimer = null; clearInterval(beatTimer); beatTimer = null; clearTimeout(retryTimer); retryTimer = null; retryAt = null;
    pairing = null; storedKey = ''; memberEmails = new Set(); memberInfo = { count: 0, at: null, error: '' };
    await store.del('skjold_pairing'); await store.del('skjold_key'); await saveError(null);
    paused = true; await store.set('skjold_paused', 'true');
    return status();
  }

  function status() {
    return {
      connected: !!pairing,
      auto: !!pairing?.auto,
      source: pairing?.source || keySource(),
      paired_at: pairing?.paired_at || null,
      account: pairing?.account ? { email: pairing.account.email || '', name: pairing.account.name || '', picture: pairing.account.picture || '' } : null,
      url: remoteUrl(),
      remote: pairing ? { enabled: !!pairing.remote?.enabled, hostname: pairing.remote?.hostname || '', error: pairing.remote?.error || '' } : null,
      oidc: !!pairing?.oidc,
      tunnel: { running: tunnel.running },
      members: memberInfo,
      key_set: !!storedKey, env_key: !!env.SKJOLD_CLOUD_KEY, paused,
      error: error ? { code: error.code, message: error.message } : null,
      retry_at: retryAt
    };
  }

  const oidc = () => pairing?.oidc?.issuer && pairing.oidc.client_id ? pairing.oidc : null;
  async function isMember(email) {
    email = String(email || '').toLowerCase().trim();
    if (!pairing || !email) return false;
    if (!memberEmails.has(email)) await syncMembers();
    return memberEmails.has(email);
  }
  function stop() { stopTunnel(); clearInterval(memberTimer); clearInterval(beatTimer); clearTimeout(retryTimer); }

  // Koblingen for appvelgeren (naboene på samme konto). Brukes bare på serveren; sendes aldri til nettleseren.
  const kobling = () => (pairing ? { url: cloud(), server_id: pairing.server_id, server_secret: pairing.server_secret } : null);
  return { init, pair, setKey, disconnect, status, oidc, isMember, publicUrl: remoteUrl, syncMembers, update, stop, kobling, kall, baseUrl, get instanceId() { return instanceId; }, get tunnel() { return tunnel; } };
}
