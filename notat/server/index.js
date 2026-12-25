import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import pg from 'pg';
import { encrypt, decrypt } from './secret.js';
import { createAI } from './ai.js';
import { createFeatures, checkTotp, sjekkFilmappe } from './features.js';
import { createCollab } from './collab.js';
import { createSok } from './sok.js';
import { createSkjoldCloud, dbStore, dbMembers } from './skjold.js';
import { lagCloud, oidcAdresser } from './cloud.js';
import { lagAppvelger } from './appvelger.js';
import { createSetup } from './setup.js';
import { createKalender } from './kalender.js';
import { createGoogle } from './google.js';
import { createPublisering } from './publisering.js';
import { createFiler } from './filer.js';
import { lagGrense, klientIp, SPERRET } from './grense.js';

const PORT = +process.env.PORT || 3000;
// LISTEN_HOST=127.0.0.1 i den samlede containeren: bare Caddy i samme container når API-et. Tom = alle adresser.
const LISTEN_HOST = process.env.LISTEN_HOST || undefined;
const UPDATER = process.env.UPDATER_URL || 'http://updater:8080';
const BACKUP = process.env.BACKUP_URL || 'http://backup:8090';
// Innstillinger som endres fra appen. Miljøvariablene er bare startverdier.
const settings = {
  // KI-innstillingene gjelder bare denne Notat-serveren, uavhengig av andre Skjold-tjenester.
  ollama_enabled: 'true', ollama_url: process.env.OLLAMA_URL || '', ollama_model: '',
  // OpenAI-kompatibel lokal server (mlx_lm.server, LM Studio, oMLX …).
  openai_enabled: process.env.OPENAI_COMPAT_URL ? 'true' : 'false', openai_url: process.env.OPENAI_COMPAT_URL || '', openai_key: '', openai_model: '',
  // Tom gemini_model = nyeste Gemini Flash fra listen.
  gemini_enabled: 'false', gemini_key: '', gemini_model: '',
  claude_enabled: 'false', claude_key: '', claude_model: 'claude-opus-5-5', claude_budget: '200',
  default_model: process.env.OLLAMA_DEFAULT_MODEL ? 'ollama:' + process.env.OLLAMA_DEFAULT_MODEL : '',
  fallback: 'ollama', private_local: 'true',
  smb_host: '', smb_path: 'marg', smb_user: '', smb_pass: '', smb_domain: 'WORKGROUP', smb_version: 'SMB3',
  bk_schedule: 'nightly', bk_keep: '30', bk_encrypt: 'true', bk_key: '',
  whisper_url: process.env.WHISPER_URL || '', whisper_lang: 'no', ical_urls: '', kalender_hosts: '', workspace_name: 'Skjold Notat', allow_guests: 'false', allow_signup: process.env.ALLOW_SIGNUP === 'true' ? 'true' : 'false',
  oidc_name: 'Authentik', oidc_issuer: '', oidc_client_id: '', oidc_client_secret: '', oidc_auto_create: 'false', public_url: ''
};
const SECRET = new Set(['gemini_key', 'claude_key', 'openai_key', 'smb_pass', 'bk_key', 'oidc_client_secret']);
async function loadSettings() {
  for (const r of (await db.query('SELECT key, value FROM settings')).rows) if (r.key in settings) settings[r.key] = SECRET.has(r.key) ? decrypt(r.value) : r.value;
}
async function saveSetting(k, v) {
  settings[k] = v;
  await db.query('INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, SECRET.has(k) ? encrypt(v) : v]);
}
// Nøkler og passord sendes aldri til klienten, bare om de er satt.
const publicSettings = () => Object.fromEntries(Object.entries(settings).map(([k, v]) => SECRET.has(k) ? [k + '_set', !!v] : [k, v]));
// Andre enn administratoren får ikke oppsettet av serveren: adresser på lokalnettet, backup-målet og
// kalenderabonnementene (private iCal-adresser har ofte en hemmelig nøkkel i seg).
const BARE_ADMIN = new Set(['ollama_url', 'openai_url', 'smb_host', 'smb_path', 'smb_user', 'smb_domain', 'smb_version', 'bk_schedule', 'bk_keep', 'bk_encrypt',
  'whisper_url', 'ical_urls', 'kalender_hosts', 'oidc_issuer', 'oidc_client_id']);
const settingsFor = admin => { const s = publicSettings(); if (!admin) for (const k of BARE_ADMIN) { delete s[k]; delete s[k + '_set']; } return s; };
const ollama = () => settings.ollama_url.replace(/\/$/, '');
const HISTORY_EVERY_MS = 5 * 60 * 1000;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const ai = createAI({ db, settings });
let features;
const VERSION = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
// Skjold Cloud: kobling, tunnel og medlemmer (se skjold.js). Statusside, varsler, oppdateringer og felles utlogging: cloud.js.
const store = dbStore(db, { encrypt, decrypt });
let cloud = null;
const skjold = createSkjoldCloud({ store, members: dbMembers(db, (...a) => hash(...a)), name: () => settings.workspace_name || 'Skjold Notat', version: VERSION, publicUrlSetting: () => settings.public_url,
  pairFields: base => ({ oidc: oidcAdresser(base) }), extra: base => cloud.felt(base), onReply: svar => cloud.svar(svar) });
// Felles utlogging fra Skjold Cloud: øktene med samme sid, eller alle øktene til brukeren (sub).
async function slettOkter({ sid, sub }) {
  if (sid && sub) return (await db.query('DELETE FROM sessions WHERE skjold_sid=$1 AND user_id IN (SELECT id FROM users WHERE skjold_sub=$2)', [sid, sub])).rowCount;
  if (sid) return (await db.query('DELETE FROM sessions WHERE skjold_sid=$1', [sid])).rowCount;
  return (await db.query('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE skjold_sub=$1)', [sub])).rowCount;
}
cloud = lagCloud({ skjold, store, versjon: VERSION, updaterUrl: UPDATER, slettOkter, mapper: [{ navn: 'filer', sti: process.env.FILES_DIR || '/data/files' }] });
// Den offentlige adressen i lenker: Skjold-adressen først, så «Offentlig adresse» fra innstillingene, så adressen forespørselen kom på.
const requestBase = req => `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
// Førstegangsoppsett, roller og registrering (se setup.js).
const setup = createSetup({ db, hash: (...a) => hash(...a), skjold, audit: (...a) => audit(...a), send: (...a) => send(...a), readJson: (...a) => readJson(...a), settings });
const isAdmin = setup.isAdmin;
const publicBase = req => skjold.publicUrl() || settings.public_url?.replace(/\/$/, '') || (req ? requestBase(req) : '');

async function migrate() {
  for (let i = 0; ; i++) {
    try { await db.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')); await setup.ensureAdmin(); return; }
    catch (e) { if (i > 30) throw e; console.log('Venter på database …'); await new Promise(r => setTimeout(r, 2000)); }
  }
}

const hash = pw => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
const verify = (pw, h) => { const [salt, k] = h.split(':'); const a = Buffer.from(k, 'hex'), b = crypto.scryptSync(pw, salt, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const audit = (uid, action, detail) => db.query('INSERT INTO audit_log(user_id, action, detail) VALUES ($1,$2,$3)', [uid, action, detail]).catch(() => {});

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Filename', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS' };
const send = (res, code, body) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const readJson = req => new Promise((ok, fail) => {
  let s = ''; req.on('data', c => { s += c; if (s.length > 20e6) { fail(new Error('too large')); req.destroy(); } });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { fail(e); } });
});
const seen = new Map();
const innlogging = lagGrense();
async function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!t) return null;
  if (t.startsWith('marg_')) return features.tokenAuth(req);
  const r = await db.query('SELECT user_id FROM sessions WHERE token=$1', [t]);
  const uid = r.rows[0]?.user_id ?? null;
  if (uid && Date.now() - (seen.get(t) || 0) > 60000) { seen.set(t, Date.now()); db.query('UPDATE sessions SET last_seen=now() WHERE token=$1', [t]).catch(() => {}); }
  return uid;
}

const appvelger = lagAppvelger({ her: 'notat', kobling: () => skjold.kobling() });

const routes = {
  'GET /api/health': async (req, res) => {
    let ollama = false; try { ollama = (await fetch(ollama() + '/api/tags', { signal: AbortSignal.timeout(2000) })).ok; } catch {}
    send(res, 200, { ok: true, ollama, signup: !!(await setup.signupRole()), name: settings.workspace_name, public_url: publicBase(req) });
  },

  'POST /api/register': async (req, res) => {
    const { email, password } = await readJson(req);
    if (!email || !password || password.length < 8) return send(res, 400, { error: 'E-post og passord (minst 8 tegn) kreves' });
    const role = await setup.signupRole();
    if (!role) return send(res, 403, { error: 'Registrering er stengt. Be administratoren om en invitasjon.' });
    try {
      const u = await db.query('INSERT INTO users(email, pw_hash, role) VALUES ($1,$2,$3) RETURNING id', [email.toLowerCase().trim(), hash(password), role]);
      const token = crypto.randomBytes(32).toString('hex');
      await db.query('INSERT INTO sessions(token, user_id, user_agent) VALUES ($1,$2,$3)', [token, u.rows[0].id, String(req.headers['user-agent'] || '').slice(0, 200)]);
      audit(u.rows[0].id, 'register', email);
      send(res, 200, { token });
    } catch { send(res, 409, { error: 'Brukeren finnes allerede' }); }
  },

  'POST /api/login': async (req, res) => {
    const { email, password, code } = await readJson(req);
    // Feil passord og feil kode teller per adresse og per e-post (grense.js), så verken passordet eller den
    // sekssifrede koden kan gjettes.
    const nøkler = ['ip:' + klientIp(req), 'e:' + String(email || '').toLowerCase().trim()];
    if (innlogging.sperret(nøkler)) return send(res, 429, { error: SPERRET });
    const u = (await db.query('SELECT id, pw_hash, totp_enabled, totp_secret FROM users WHERE email=$1', [String(email || '').toLowerCase().trim()])).rows[0];
    if (!u || !verify(String(password || ''), u.pw_hash)) { innlogging.feil(nøkler); audit(null, 'login_failed', email); cloud.innloggingFeilet().catch(() => {}); return send(res, 401, { error: 'Feil e-post eller passord' }); }
    if (u.totp_enabled) {
      if (!code) return send(res, 401, { error: 'Skriv inn koden fra autentiseringsappen', need_totp: true });
      if (!checkTotp(u.totp_secret, code)) { innlogging.feil(nøkler); audit(u.id, 'login_failed_2fa', ''); cloud.innloggingFeilet().catch(() => {}); return send(res, 401, { error: 'Feil kode', need_totp: true }); }
    }
    innlogging.ok(nøkler);
    const token = crypto.randomBytes(32).toString('hex');
    await db.query('INSERT INTO sessions(token, user_id, user_agent) VALUES ($1,$2,$3)', [token, u.id, String(req.headers['user-agent'] || '').slice(0, 200)]);
    audit(u.id, 'login', req.headers['user-agent']);
    send(res, 200, { token });
    isAdmin(u.id).then(admin => cloud.innlogging({ uid: u.id, admin, ua: req.headers['user-agent'], epost: String(email || '').toLowerCase().trim() })).catch(() => {});
  },

  'POST /api/logout': async (req, res) => {
    const t = (req.headers.authorization || '').replace(/^Bearer /, '');
    await db.query('DELETE FROM sessions WHERE token=$1', [t]);
    send(res, 200, { ok: true });
  },

  'GET /api/workspace': async (req, res, uid) => {
    const w = (await db.query('SELECT version, data FROM workspaces WHERE user_id=$1', [uid])).rows[0];
    send(res, 200, w || { version: 0, data: null });
  },

  // Optimistisk låsing: klienten sender versjonen den bygde på. Ved konflikt får den serverkopien tilbake.
  'PUT /api/workspace': async (req, res, uid) => {
    const { baseVersion = 0, data } = await readJson(req);
    if (!data || typeof data !== 'object') return send(res, 400, { error: 'data mangler' });
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      const cur = (await c.query('SELECT version, data, updated_at FROM workspaces WHERE user_id=$1 FOR UPDATE', [uid])).rows[0];
      if (cur && cur.version !== baseVersion) { await c.query('ROLLBACK'); return send(res, 409, { version: cur.version, data: cur.data }); }
      const version = (cur?.version || 0) + 1;
      if (cur && Date.now() - new Date(cur.updated_at).getTime() > HISTORY_EVERY_MS)
        await c.query('INSERT INTO history(user_id, version, data) VALUES ($1,$2,$3)', [uid, cur.version, cur.data]);
      await c.query(`INSERT INTO workspaces(user_id, version, data, updated_at) VALUES ($1,$2,$3,now())
        ON CONFLICT (user_id) DO UPDATE SET version=$2, data=$3, updated_at=now()`, [uid, version, data]);
      await c.query('COMMIT');
      send(res, 200, { version });
      features.fireWebhooks(uid, cur?.data, data).catch(() => {});
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  },

  'GET /api/history': async (req, res, uid) => {
    const r = await db.query('SELECT id, version, created_at FROM history WHERE user_id=$1 ORDER BY id DESC LIMIT 200', [uid]);
    send(res, 200, r.rows);
  },

  'GET /api/settings': async (req, res, uid) => {
    let ollamaOk = false; try { ollamaOk = !!ollama() && (await fetch(ollama() + '/api/tags', { signal: AbortSignal.timeout(3000) })).ok; } catch {}
    const admin = await isAdmin(uid);
    send(res, 200, { ...settingsFor(admin), ollama_ok: ollamaOk, claude_used: Math.round(await ai.usage()), admin, public_base: publicBase(req) });
  },

  'PUT /api/settings': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator kan endre serverinnstillinger' });
    const body = await readJson(req), changed = [];
    for (const k of Object.keys(settings)) if (typeof body[k] === 'string' && k !== 'bk_key') { await saveSetting(k, body[k].trim()); changed.push(k); }
    // Kalenderabonnementer på lokalnettet er valgt av administratoren: verten godkjennes (se features.js, hentIcal).
    if (changed.includes('ical_urls')) await features.godkjennIcalVerter(settings.ical_urls).catch(() => {});
    audit(uid, 'settings', changed.join(', '));
    send(res, 200, publicSettings());
  },

  'POST /api/ai/test': async (req, res, uid) => {
    const { provider, key } = await readJson(req);
    // En ny nøkkel kan bare testes av administratoren (den sendes videre til Google eller Anthropic).
    if (key !== undefined && !(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator kan sette opp KI' });
    try { send(res, 200, await ai.test(provider, key !== undefined ? { key: String(key) } : {})); } catch (e) { send(res, 200, { ok: false, error: e.message }); }
  },

  // Sikkerhetskopi går via backup-tjenesten (smbclient, pg_dump).
  'GET /api/backup/status': async (req, res, uid) => proxyBackup(res, uid, '/status'),
  'GET /api/backup/list': async (req, res, uid) => proxyBackup(res, uid, '/list'),
  'POST /api/backup/test': async (req, res, uid) => proxyBackup(res, uid, '/test', 'POST'),
  'POST /api/backup/run': async (req, res, uid) => proxyBackup(res, uid, '/run', 'POST'),
  'POST /api/backup/restore': async (req, res, uid) => { const b = await readJson(req); audit(uid, 'restore_start', b.name); proxyBackup(res, uid, '/restore', 'POST', b); },
  'POST /api/backup/pages': async (req, res, uid) => {
    const { name } = await readJson(req), email = (await db.query('SELECT email FROM users WHERE id=$1', [uid])).rows[0].email;
    proxyBackup(res, uid, '/pages', 'POST', { name, email });
  },
  'POST /api/backup/upload': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    const chunks = []; for await (const c of req) chunks.push(c);
    try { const r = await fetch(BACKUP + '/restore-upload', { method: 'POST', body: Buffer.concat(chunks) }); audit(uid, 'restore_upload', ''); send(res, r.status, await r.json()); }
    catch { send(res, 502, { error: 'Backup-tjenesten svarer ikke' }); }
  },
  'GET /api/backup/key': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    await loadSettings(); audit(uid, 'backup_key_shown', ''); send(res, 200, { key: settings.bk_key });
  },

  'GET /api/audit': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    const r = await db.query('SELECT a.action, a.detail, a.created_at, u.email FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200');
    send(res, 200, r.rows);
  },

  // Serveroppdatering går via updater-tjenesten, som har tilgang til Docker og git-repoet.
  'GET /api/server/version': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    try { send(res, 200, await (await fetch(UPDATER + '/status', { signal: AbortSignal.timeout(30000) })).json()); }
    catch { send(res, 502, { error: 'Oppdateringstjenesten svarer ikke' }); }
  },

  'POST /api/server/update': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    try { const r = await fetch(UPDATER + '/update', { method: 'POST' }); audit(uid, 'server_update', ''); if (r.status === 202) cloud.oppdateringStartet()?.catch?.(() => {}); send(res, r.status, await r.json()); }
    catch { send(res, 502, { error: 'Oppdateringstjenesten svarer ikke' }); }
  },

  // ----- Appvelgeren («Skjold-tjenestene»): lenker rett til de andre tjenestene på kontoen (appvelger.js) -----
  'GET /api/apps': async (req, res) => send(res, 200, await appvelger.liste()),

  // ----- Skjold Cloud (bare administrator) -----
  'GET /api/skjold': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    send(res, 200, skjold.status());
  },
  'POST /api/skjold/key': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    const { key } = await readJson(req);
    try { const st = await skjold.setKey(key); audit(uid, 'skjold_key', st.connected ? 'koblet' : st.error?.code || ''); send(res, 200, st); }
    catch (e) { send(res, e.code || 500, { error: e.message }); }
  },
  'POST /api/skjold/disconnect': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    const st = await skjold.disconnect(); audit(uid, 'skjold_disconnect', ''); send(res, 200, st);
  },
  'POST /api/skjold/sync': async (req, res, uid) => {
    if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
    const r = await skjold.syncMembers(); send(res, r ? 200 : 502, r ? { ...r, status: skjold.status() } : { error: skjold.status().members.error || 'Ikke koblet' });
  },

  'GET /api/models': async (req, res) => send(res, 200, await ai.models()),

  // Strømmer ren tekst tilbake fra KI-en. Arbeidsområdet trengs for å vise lenker som sidenavn.
  'POST /api/ai': async (req, res, uid) => {
    const body = await readJson(req);
    let started = false;
    const write = t => { if (!started) { started = true; res.writeHead(200, { ...cors, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }); } res.write(t); };
    try { const used = await ai.run(body, write, { pages: (await features.workspace(uid).catch(() => ({}))).pages || {} }); audit(uid, 'ai', `${used.provider}:${used.model}`); }
    catch (e) { if (!started) return send(res, e.code || 502, { error: e.message }); res.write(`\n\n(${e.message})`); }
    res.end();
  }
};
async function proxyBackup(res, uid, path, method = 'GET', body) {
  if (!(await isAdmin(uid))) return send(res, 403, { error: 'Bare administrator' });
  try {
    const r = await fetch(BACKUP + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    send(res, r.status, await r.json());
  } catch { send(res, 502, { error: 'Backup-tjenesten svarer ikke' }); }
}
const PUBLIC = new Set(['GET /api/health', 'POST /api/register', 'POST /api/login']);

features = createFeatures({ db, send, readJson, audit, isAdmin, hash, verify, settings, saveSetting, cors, publicBase, grense: innlogging });
Object.assign(routes, features.routes);
const collab = createCollab({ db, send, readJson, audit, isAdmin, ssoRole: setup.ssoRole, settings, saveWs: features.saveWs, workspace: features.workspace, FILES: features.FILES, cors, hash, skjold, publicBase,
  onLogin: async ({ uid, ua, email, via }) => cloud.innlogging({ uid, admin: await isAdmin(uid), ua, epost: email, via }) });
Object.assign(routes, collab.routes);
collab.publicKeys.forEach(k => PUBLIC.add(k));
// «Publiser som nettside»: publisering.js. «Logg inn med Skjold» for sider som bare er for Skjold-brukere går via collab.js.
const publisering = createPublisering({ db, send, readJson, audit, hash, verify, publicBase, workspace: features.workspace, FILES: features.FILES, skjold, startSkjoldLogin: collab.startPublishLogin });
collab.onPublishLogin(publisering.skjoldLoggedIn);
Object.assign(routes, publisering.routes);
// Filer og vedlegg: bare for den som har tilgang (Bearer eller signert adresse), og levert trygt. Se filer.js.
const filer = createFiler({ db, send, auth: req => auth(req), workspace: features.workspace, FILES: features.FILES, cors });
Object.assign(routes, filer.routes);
const paramRoutes = [...filer.param, ...features.param, ...publisering.param];
Object.assign(routes, setup.routes);
// Synk med Skjold Kalender (Skjoldlab): kalender.js
Object.assign(routes, createKalender({ db, send, readJson, audit, isAdmin, saveWs: features.saveWs, workspace: features.workspace, encrypt, decrypt, settings, saveSetting }).routes);
// Google Kalender fra Skjold-kontoen: google.js
const google = createGoogle({ db, send, readJson, audit: (...a) => audit(...a), skjold, publicBase });
Object.assign(routes, google.routes);
google.publicKeys.forEach(k => PUBLIC.add(k));
setup.publicKeys.forEach(k => PUBLIC.add(k));
// Søk fra Skjold OS, som den innloggede brukeren: sok.js
Object.assign(routes, createSok({ send, workspace: uid => features.workspace(uid) }).routes);
// Felles utlogging fra Skjold Cloud (back- og front-channel): cloud.js
Object.assign(routes, cloud.routes);
cloud.publicKeys.forEach(k => PUBLIC.add(k));

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = req.url.split('?')[0], key = `${req.method} ${url}`;
  let h = routes[key], isPublic = PUBLIC.has(key), params = [];
  if (!h) for (const [m, re, pub, fn] of paramRoutes) {
    const mm = url.match(re);
    if (mm && (m instanceof RegExp ? m.test(req.method) : m === req.method)) { h = fn; isPublic = pub; params = mm.slice(1); break; }
  }
  if (!h) return send(res, 404, { error: 'Ikke funnet' });
  try {
    let uid = null;
    if (!isPublic) { uid = await auth(req); if (!uid) return send(res, 401, { error: 'Ikke innlogget' }); }
    await h(req, res, uid, params);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Serverfeil' }); else res.end();
  }
}).listen(PORT, LISTEN_HOST, async () => { sjekkFilmappe(features.FILES); await migrate(); await loadSettings(); setInterval(() => loadSettings().catch(() => {}), 60000);
  // Etter koblingen: meld resultatet av en oppdatering som startet Notat på nytt (cloud.js).
  skjold.init().catch(e => console.error('Skjold Cloud:', e.message)).finally(() => Promise.resolve(cloud.start()).catch(e => console.error('Skjold Cloud:', e.message))); console.log(`Skjold Notat API på :${PORT}`); });
