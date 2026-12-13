import crypto from 'node:crypto';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { pageForAi, fromAi } from './lenker.js';
import { scopeAllows, privateIp, isLocalHost } from './kalender.js';
import { lagTryggFetch, lesMaks } from './trygg-tilkobling.js';
import { lagGrense, SPERRET } from './grense.js';

// Funksjoner utover synk og AI: filer, personer, sikkerhet, publisering, historikk,
// webhooks, API-nøkler/MCP, transkribering og kalenderabonnement.
const FILES = process.env.FILES_DIR || '/data/files';
const MAX_FILE = 25 * 1024 * 1024;

// Forklaring på norsk når filmappen ikke kan brukes (vises i appen og i loggen).
export function filmappeFeil(e, mappe = FILES) {
  const grunn = {
    EACCES: 'serveren har ikke skrivetilgang til filmappen',
    EPERM: 'serveren har ikke skrivetilgang til filmappen',
    EROFS: 'filmappen er skrivebeskyttet',
    ENOSPC: 'disken er full',
    EDQUOT: 'diskkvoten er brukt opp',
    ENOENT: 'filmappen finnes ikke',
  }[e?.code] || 'filmappen kan ikke brukes';
  return `Kunne ikke lagre filen: ${grunn} (${mappe}). Administratoren av serveren må rette dette.`;
}

// Sjekker ved oppstart at filmappen kan skrives til, så feilen står tydelig i loggen før noen prøver å laste opp.
export function sjekkFilmappe(mappe = FILES) {
  try {
    fs.mkdirSync(mappe, { recursive: true });
    const t = path.join(mappe, `.skrivetest-${process.pid}`);
    fs.writeFileSync(t, 'ok');
    fs.rmSync(t, { force: true });
    return null;
  } catch (e) {
    const tekst = filmappeFeil(e, mappe);
    console.error('ADVARSEL:', tekst, `Prøv: chown -R 1000:1000 på mappen som er montert som ${mappe}.`);
    return tekst;
  }
}
const MAX_ICS = 5 * 1024 * 1024;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- TOTP (RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32encode = buf => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
const b32decode = s => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const totp = (secret, step) => {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
};
export const checkTotp = (secret, code) => { const now = Math.floor(Date.now() / 30000); return [-1, 0, 1].some(d => totp(secret, now + d) === String(code).replace(/\s/g, '')); };

// ---------- Enkel ICS-parser ----------
function parseIcs(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), events = []; let ev = null;
  const date = v => { const m = v.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/); if (!m) return null; const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m; return { iso: `${y}-${mo}-${d}T${h}:${mi}:${s}${z ? 'Z' : ''}`, allDay: !m[4] }; };
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') ev = {};
    else if (l === 'END:VEVENT') { if (ev?.start) events.push(ev); ev = null; }
    else if (ev) {
      const i = l.indexOf(':'); if (i < 0) continue;
      const k = l.slice(0, i).split(';')[0], v = l.slice(i + 1).replace(/\\,/g, ',').replace(/\\n/g, '\n');
      if (k === 'SUMMARY') ev.title = v; else if (k === 'LOCATION') ev.location = v;
      else if (k === 'DTSTART') { const d = date(v); if (d) { ev.start = d.iso; ev.allDay = d.allDay; } }
      else if (k === 'DTEND') { const d = date(v); if (d) ev.end = d.iso; }
    }
  }
  return events;
}

// Publiserte sider (/p/…) ligger i publisering.js, HTML-en i publish.js.

export function createFeatures({ db, send, readJson, audit, isAdmin, hash, verify, settings, saveSetting, cors, publicBase = () => '', grense = lagGrense(), slåOpp, lookup }) {
  fs.mkdirSync(FILES, { recursive: true });
  const readBody = (req, max) => new Promise((ok, fail) => { const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > max) { fail(Object.assign(new Error('Filen er for stor (maks 25 MB)'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks))); req.on('error', fail); });
  const workspace = async uid => (await db.query('SELECT data FROM workspaces WHERE user_id=$1', [uid])).rows[0]?.data || { pages: {} };
  const adminOnly = async (uid, res) => { if (await isAdmin(uid)) return true; send(res, 403, { error: 'Bare administrator' }); return false; };

  // ---------- Henting fra nettet (SSRF-vern) ----------
  // Adresser fra brukerne (webhooks fra gjester) og fra kalenderabonnementer hentes med en fetch som sjekker IP-adressen
  // ved hver tilkobling (DNS-rebinding) og ved hver omdirigering. Private adresser avvises.
  const bareHttp = u => { const x = new URL(u); if (!/^https?:$/.test(x.protocol) || x.username || x.password) throw Object.assign(new Error('Bare http og https'), { code: 'EFORBUDT' }); };
  const offentligFetch = lagTryggFetch({ forbudt: privateIp, slåOpp, sjekk: bareHttp });
  const approvedHosts = () => String(settings.kalender_hosts || '').split(/[\s,]+/).filter(Boolean).map(s => s.toLowerCase());
  // Lokale navn og private IP-adresser skrevet rett inn (uten oppslag i DNS): administratoren har valgt lokalnettet med vilje.
  const lokalVert = h => { h = h.replace(/^\[|\]$/g, ''); return /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i.test(h) || (net.isIP(h) ? privateIp(h) : !h.includes('.')); };
  /** Henter et kalenderabonnement. Verten administratoren skrev inn, kan ligge på lokalnettet hvis den er godkjent
   *  (kalender_hosts) eller er en lokal adresse. Da følges omdirigeringer bare innenfor samme vert. Ellers er alt vernet. */
  async function hentIcal(adresse) {
    const u = new URL(String(adresse).replace(/^webcal:/i, 'https:'));
    bareHttp(u.href);
    const vert = u.hostname.toLowerCase(), lokal = approvedHosts().includes(vert) || lokalVert(vert);
    const f = lokal ? lagTryggFetch({ forbudt: (ip, v) => v !== vert.replace(/^\[|\]$/g, '') && privateIp(ip), slåOpp, sjekk: bareHttp }) : offentligFetch;
    const r = await f(u.href, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(String(r.status));
    return (await lesMaks(r, MAX_ICS)).toString('utf8');
  }
  // Administratoren lagrer kalenderabonnementer: verter som peker til lokalnettet godkjennes (som Skjold Kalender).
  async function godkjennIcalVerter(tekst) {
    const nye = [];
    for (const a of String(tekst || '').split(/\s+/).filter(Boolean)) {
      try { const h = new URL(a.replace(/^webcal:/i, 'https:')).hostname.toLowerCase(); if (!approvedHosts().includes(h) && !nye.includes(h) && await isLocalHost(h, lookup)) nye.push(h); } catch {}
    }
    if (nye.length) await saveSetting('kalender_hosts', [...approvedHosts(), ...nye].join(' '));
    return nye;
  }

  // Webhooks: kalles når sider endres. Gjester kan bare sende til adresser ute på nettet.
  const erGjest = async uid => (await db.query('SELECT role FROM users WHERE id=$1', [uid])).rows[0]?.role === 'guest';
  async function fireWebhooks(uid, before, after) {
    const hooks = (await db.query('SELECT url, secret FROM webhooks WHERE user_id=$1 AND enabled', [uid])).rows;
    if (!hooks.length) return;
    const send_ = (await erGjest(uid)) ? offentligFetch : fetch;
    const b = before?.pages || {}, a = after?.pages || {};
    const changed = Object.keys(a).filter(id => !b[id] || (a[id].t || 0) !== (b[id].t || 0)).map(id => ({ id, title: a[id].title, event: b[id] ? 'page.updated' : 'page.created' }));
    const deleted = Object.keys(b).filter(id => !a[id]).map(id => ({ id, title: b[id].title, event: 'page.deleted' }));
    const events = [...changed, ...deleted]; if (!events.length) return;
    const body = JSON.stringify({ events, at: new Date().toISOString() });
    for (const h of hooks) send_(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Marg-Signature': crypto.createHmac('sha256', h.secret).update(body).digest('hex') }, body, signal: AbortSignal.timeout(8000) }).catch(() => {});
  }

  // API-nøkler (for MCP og skript)
  async function tokenAuth(req) {
    const t = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!t.startsWith('marg_')) return null;
    const r = await db.query('UPDATE api_tokens SET last_used=now() WHERE token_hash=$1 RETURNING user_id, scope', [sha(t)]);
    // En nøkkel med scope (f.eks. «kalender» for Skjold Kalender) gjelder bare sine egne ruter (kalender.js).
    if (!r.rows[0] || !scopeAllows(r.rows[0].scope, req.url)) return null;
    return r.rows[0].user_id;
  }

  // ---------- MCP (JSON-RPC over HTTP) ----------
  // KI-en ser lenker som [[Tittel]] (ikke [[#id]]), og [[Tittel]] den skriver blir [[#id]] når tittelen er entydig
  const MCP_TOOLS = [
    { name: 'search_pages', description: 'Søk i sidene i Skjold Notat etter tittel eller innhold.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
    { name: 'read_page', description: 'Les hele innholdet i en side.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
    { name: 'create_page', description: 'Lag en ny side med tittel og tekst (avsnitt skilles med tom linje). Lenk til andre sider med [[Sidenavn]].', inputSchema: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title'] } },
    { name: 'append_to_page', description: 'Legg til tekst nederst i en side. Lenk til andre sider med [[Sidenavn]].', inputSchema: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['id', 'text'] } }
  ];
  async function saveWs(uid, f) {
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      const cur = (await c.query('SELECT version, data FROM workspaces WHERE user_id=$1 FOR UPDATE', [uid])).rows[0];
      const data = f(cur?.data || { pages: {}, rows: [], recent: [], priv: [] });
      await c.query(`INSERT INTO workspaces(user_id, version, data, updated_at) VALUES ($1,$2,$3,now()) ON CONFLICT (user_id) DO UPDATE SET version=$2, data=$3, updated_at=now()`, [uid, (cur?.version || 0) + 1, data]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
  const rid = () => crypto.randomBytes(5).toString('base64url');
  const toBlocks = (text, pages = {}) => String(fromAi(text || '', pages)).split(/\n{2,}/).map(t => t.trim()).filter(Boolean).map(t => ({ id: rid(), type: /^#{1,3} /.test(t) ? 'h' : 'p', text: t.replace(/^#{1,3} /, '') }));
  async function mcpCall(uid, name, args) {
    const ws = await workspace(uid), pages = ws.pages || {};
    if (name === 'search_pages') {
      const q = String(args.query || '').toLowerCase();
      return Object.entries(pages).filter(([, p]) => !p.trashed && pageForAi(p, pages).toLowerCase().includes(q)).slice(0, 20).map(([id, p]) => `${id}: ${p.title || 'Uten tittel'}`).join('\n') || 'Ingen treff.';
    }
    if (name === 'read_page') { const p = pages[args.id]; if (!p) throw new Error('Fant ikke siden'); return pageForAi(p, pages); }
    if (name === 'create_page') {
      const id = 'p' + rid();
      await saveWs(uid, d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'doc', title: args.title, props: [], blocks: toBlocks(args.text, d.pages), t: Date.now() } }, priv: [id, ...(d.priv || [])] }));
      return `Opprettet siden ${id}.`;
    }
    if (name === 'append_to_page') {
      if (!pages[args.id]) throw new Error('Fant ikke siden');
      await saveWs(uid, d => ({ ...d, pages: { ...d.pages, [args.id]: { ...d.pages[args.id], blocks: [...(d.pages[args.id].blocks || []), ...toBlocks(args.text, d.pages)], t: Date.now() } } }));
      return 'Lagt til.';
    }
    throw new Error('Ukjent verktøy');
  }

  const routes = {
    // ----- Filer og vedlegg -----
    'POST /api/files': async (req, res, uid) => {
      let name; try { name = decodeURIComponent(req.headers['x-filename'] || 'fil'); } catch { name = String(req.headers['x-filename'] || 'fil'); }
      const mime = req.headers['content-type'] || 'application/octet-stream';
      let buf; try { buf = await readBody(req, MAX_FILE); } catch (e) { return send(res, e.code || 400, { error: e.message }); }
      const id = crypto.randomBytes(18).toString('base64url');
      // Filmappen kan mangle eller være uten skrivetilgang (f.eks. en montert mappe eid av en annen bruker). Da sier vi
      // hva som er galt, i stedet for bare «Serverfeil».
      try {
        fs.mkdirSync(FILES, { recursive: true });
        fs.writeFileSync(path.join(FILES, id), buf);
      } catch (e) {
        console.error('Opplasting: fikk ikke lagret filen i', FILES, e);
        return send(res, 507, { error: filmappeFeil(e) });
      }
      await db.query('INSERT INTO files(id, user_id, name, mime, size) VALUES ($1,$2,$3,$4,$5)', [id, uid, name.slice(0, 200), mime, buf.length]);
      send(res, 200, { id, url: `/api/files/${id}`, name, mime, size: buf.length });
    },

    // ----- Personer -----
    // Gjester ser bare seg selv og dem de deler sider med (ikke e-posten til alle på serveren).
    // Tofaktor og «sist aktiv» ser bare administratoren (og hver person for seg selv).
    'GET /api/users': async (req, res, uid) => {
      const r = await db.query('SELECT id, email, name, picture, skjold_sub IS NOT NULL skjold, role, totp_enabled, created_at, (SELECT max(last_seen) FROM sessions s WHERE s.user_id=u.id) last_seen FROM users u ORDER BY id');
      const admin = await isAdmin(uid), meg = r.rows.find(u => u.id === uid);
      let rader = r.rows;
      if (!admin && meg?.role === 'guest') {
        const kjent = new Set((await db.query(
          `SELECT s.owner_id a, s.member_id b FROM shares s WHERE s.owner_id=$1 OR s.member_id=$1
           UNION SELECT o.member_id a, o.owner_id b FROM shares s JOIN shares o ON o.owner_id=s.owner_id AND o.page_id=s.page_id WHERE s.member_id=$1`, [uid])).rows.flatMap(x => [x.a, x.b]));
        rader = rader.filter(u => u.id === uid || kjent.has(u.id));
      }
      send(res, 200, rader.map(u => {
        const ut = { ...u, me: u.id === uid, canEdit: admin };
        if (!admin && u.id !== uid) { delete ut.totp_enabled; delete ut.last_seen; delete ut.created_at; if (meg?.role === 'guest') delete ut.role; }
        return ut;
      }));
    },
    'POST /api/users': async (req, res, uid) => {
      if (!(await adminOnly(uid, res))) return;
      const { email, password, role = 'member' } = await readJson(req);
      if (!email || !password || password.length < 8) return send(res, 400, { error: 'E-post og passord (minst 8 tegn) kreves' });
      try { await db.query('INSERT INTO users(email, pw_hash, role) VALUES ($1,$2,$3)', [email.toLowerCase().trim(), hash(password), ['admin', 'guest'].includes(role) ? role : 'member']); }
      catch { return send(res, 409, { error: 'Brukeren finnes allerede' }); }
      audit(uid, 'user_invited', email); send(res, 200, { ok: true });
    },

    // ----- Sikkerhet -----
    'GET /api/security': async (req, res, uid) => {
      const u = (await db.query('SELECT totp_enabled FROM users WHERE id=$1', [uid])).rows[0];
      const cur = (req.headers.authorization || '').replace(/^Bearer /, '');
      const s = (await db.query('SELECT token, user_agent, created_at, last_seen FROM sessions WHERE user_id=$1 ORDER BY last_seen DESC', [uid])).rows;
      send(res, 200, { totp: u.totp_enabled, sessions: s.map(x => ({ id: sha(x.token).slice(0, 16), agent: x.user_agent, created: x.created_at, seen: x.last_seen, current: x.token === cur })) });
    },
    'POST /api/security/password': async (req, res, uid) => {
      const { current, next } = await readJson(req);
      // En stjålet økt skal ikke kunne gjette seg til passordet her heller.
      if (grense.sperret(['u:' + uid])) return send(res, 429, { error: SPERRET });
      const u = (await db.query('SELECT pw_hash FROM users WHERE id=$1', [uid])).rows[0];
      if (!verify(String(current || ''), u.pw_hash)) { grense.feil(['u:' + uid]); return send(res, 400, { error: 'Feil nåværende passord' }); }
      if (!next || next.length < 8) return send(res, 400, { error: 'Nytt passord må ha minst 8 tegn' });
      await db.query('UPDATE users SET pw_hash=$1 WHERE id=$2', [hash(next), uid]); audit(uid, 'password_changed', ''); send(res, 200, { ok: true });
    },
    'POST /api/security/totp/setup': async (req, res, uid) => {
      const secret = b32encode(crypto.randomBytes(20));
      await db.query('UPDATE users SET totp_secret=$1, totp_enabled=false WHERE id=$2', [secret, uid]);
      const email = (await db.query('SELECT email FROM users WHERE id=$1', [uid])).rows[0].email;
      send(res, 200, { secret, uri: `otpauth://totp/Skjold%20Notat:${encodeURIComponent(email)}?secret=${secret}&issuer=Skjold%20Notat` });
    },
    'POST /api/security/totp/enable': async (req, res, uid) => {
      const { code } = await readJson(req);
      const u = (await db.query('SELECT totp_secret FROM users WHERE id=$1', [uid])).rows[0];
      if (!u.totp_secret || !checkTotp(u.totp_secret, code)) return send(res, 400, { error: 'Feil kode' });
      await db.query('UPDATE users SET totp_enabled=true WHERE id=$1', [uid]); audit(uid, '2fa_enabled', ''); send(res, 200, { ok: true });
    },
    'POST /api/security/totp/disable': async (req, res, uid) => {
      const { code } = await readJson(req);
      if (grense.sperret(['u:' + uid])) return send(res, 429, { error: SPERRET });
      const u = (await db.query('SELECT totp_secret, totp_enabled FROM users WHERE id=$1', [uid])).rows[0];
      if (u.totp_enabled && !checkTotp(u.totp_secret, code)) { grense.feil(['u:' + uid]); return send(res, 400, { error: 'Feil kode' }); }
      await db.query('UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE id=$1', [uid]); audit(uid, '2fa_disabled', ''); send(res, 200, { ok: true });
    },
    'POST /api/security/logout-others': async (req, res, uid) => {
      const cur = (req.headers.authorization || '').replace(/^Bearer /, '');
      const r = await db.query('DELETE FROM sessions WHERE user_id=$1 AND token<>$2', [uid, cur]);
      audit(uid, 'logout_others', String(r.rowCount)); send(res, 200, { count: r.rowCount });
    },

    // ----- Sidehistorikk -----
    'POST /api/history/page': async (req, res, uid) => {
      const { pageId } = await readJson(req);
      const r = await db.query(`SELECT id, version, created_at, data->'pages'->$2 page FROM history WHERE user_id=$1 AND data->'pages' ? $2 ORDER BY id DESC LIMIT 100`, [uid, pageId]);
      const out = []; let last = null;
      for (const h of r.rows) { const key = JSON.stringify(h.page); if (key !== last) out.push({ id: h.id, at: h.created_at, page: h.page }); last = key; }
      send(res, 200, out);
    },

    // ----- Webhooks -----
    'GET /api/webhooks': async (req, res, uid) => send(res, 200, (await db.query('SELECT id, url, enabled, created_at FROM webhooks WHERE user_id=$1 ORDER BY id', [uid])).rows),
    'POST /api/webhooks': async (req, res, uid) => {
      const { url, id, enabled, remove } = await readJson(req);
      if (remove) await db.query('DELETE FROM webhooks WHERE id=$1 AND user_id=$2', [id, uid]);
      else if (id) await db.query('UPDATE webhooks SET enabled=$1 WHERE id=$2 AND user_id=$3', [!!enabled, id, uid]);
      else {
        if (!/^https?:\/\//.test(url || '')) return send(res, 400, { error: 'Ugyldig adresse' });
        if (await erGjest(uid)) { let lokal = true; try { lokal = await isLocalHost(new URL(url).hostname, lookup); } catch {} if (lokal) return send(res, 400, { error: 'Gjester kan ikke sende webhooks til lokalnettet' }); }
        const secret = crypto.randomBytes(16).toString('hex');
        await db.query('INSERT INTO webhooks(user_id, url, secret) VALUES ($1,$2,$3)', [uid, url, secret]);
        return send(res, 200, { secret });
      }
      send(res, 200, { ok: true });
    },

    // ----- API-nøkler -----
    'GET /api/tokens': async (req, res, uid) => send(res, 200, (await db.query('SELECT substr(token_hash,1,12) id, name, scope, created_at, last_used FROM api_tokens WHERE user_id=$1 ORDER BY created_at', [uid])).rows),
    'POST /api/tokens': async (req, res, uid) => {
      const { name, removeId } = await readJson(req);
      if (removeId) { await db.query('DELETE FROM api_tokens WHERE user_id=$1 AND substr(token_hash,1,12)=$2', [uid, removeId]); return send(res, 200, { ok: true }); }
      const token = 'marg_' + crypto.randomBytes(24).toString('base64url');
      await db.query('INSERT INTO api_tokens(token_hash, user_id, name) VALUES ($1,$2,$3)', [sha(token), uid, String(name || 'Nøkkel').slice(0, 60)]);
      audit(uid, 'api_token_created', name); send(res, 200, { token });
    },

    // ----- Transkribering (whisper) -----
    'POST /api/transcribe': async (req, res, uid) => {
      if (!settings.whisper_url) return send(res, 503, { error: 'Whisper er ikke satt opp. Legg inn adressen under Innstillinger → Møtenotater.' });
      let buf; try { buf = await readBody(req, 200 * 1024 * 1024); } catch (e) { return send(res, 413, { error: e.message }); }
      const form = new FormData();
      form.append('audio_file', new Blob([buf], { type: req.headers['content-type'] || 'audio/webm' }), 'opptak.webm');
      const lang = settings.whisper_lang === 'auto' ? '' : `&language=${settings.whisper_lang || 'no'}`;
      try {
        const r = await fetch(settings.whisper_url.replace(/\/$/, '') + `/asr?task=transcribe&output=txt${lang}`, { method: 'POST', body: form });
        if (!r.ok) return send(res, 502, { error: 'Whisper: ' + (await r.text()).slice(0, 200) });
        audit(uid, 'transcribe', `${Math.round(buf.length / 1024)} kB`); send(res, 200, { text: (await r.text()).trim() });
      } catch { send(res, 502, { error: 'Whisper svarer ikke' }); }
    },

    // ----- Kalenderabonnement (ICS) -----
    'GET /api/calendar': async (req, res, uid) => {
      const urls = (settings.ical_urls || '').split(/\s+/).filter(Boolean), events = [], errors = [];
      for (const u of urls) {
        try {
          events.push(...parseIcs(await hentIcal(u)));
        }
        catch { errors.push(u); }
      }
      // kilder: hvor mange adresser som er lagt inn, så appen kan si fra når ingen kalender er koblet til
      send(res, 200, { events, errors, kilder: urls.length });
    },

    // ----- MCP -----
    'POST /api/mcp': async (req, res, uid) => {
      const m = await readJson(req), reply = result => send(res, 200, { jsonrpc: '2.0', id: m.id, result }), fail = (code, message) => send(res, 200, { jsonrpc: '2.0', id: m.id, error: { code, message } });
      if (m.method === 'initialize') return reply({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'skjold-notat', title: 'Skjold Notat', version: '1.0.0' } });
      if (m.method?.startsWith('notifications/')) { res.writeHead(202, cors); return res.end(); }
      if (m.method === 'tools/list') return reply({ tools: MCP_TOOLS });
      if (m.method === 'tools/call') {
        try { const text = await mcpCall(uid, m.params?.name, m.params?.arguments || {}); audit(uid, 'mcp', m.params?.name); return reply({ content: [{ type: 'text', text }] }); }
        catch (e) { return reply({ content: [{ type: 'text', text: e.message }], isError: true }); }
      }
      if (m.method === 'ping') return reply({});
      fail(-32601, 'Ukjent metode');
    }
  };

  // Ruter med parametre
  const param = [
    // GET /api/files/<id> ligger i filer.js (tilgang og trygg levering).
    ['POST', /^\/api\/users\/(\d+)$/, false, async (req, res, uid, [id]) => {
      if (!(await adminOnly(uid, res))) return;
      const { role, remove } = await readJson(req);
      if (+id === uid) return send(res, 400, { error: 'Du kan ikke endre deg selv' });
      if (remove) await db.query('DELETE FROM users WHERE id=$1', [id]);
      else await db.query('UPDATE users SET role=$1 WHERE id=$2', [['admin', 'guest'].includes(role) ? role : 'member', id]);
      audit(uid, remove ? 'user_removed' : 'user_role', id); send(res, 200, { ok: true });
    }]
  ];

  return { routes, param, tokenAuth, fireWebhooks, saveWs, workspace, FILES, hentIcal, godkjennIcalVerter, offentligFetch };
}
