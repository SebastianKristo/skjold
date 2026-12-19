import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWs from '@fastify/websocket';
import fastifyCors from '@fastify/cors';
import cron from 'node-cron';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { openDb, getSetting, setSetting } from './db.js';
import { checkPass, hashPass, createUser, ensureAdmin, newSession, userFromToken, tokenOf, docRole, RANK, publicUser } from './auth.js';
import { compileTex, compileCache, synctexEdit, synctexView, kø } from './compile.js';
import { figureStore, renderFigures } from './figures.js';
import { gjestMail, sendMail, inviteMail, sharedMail, commentMail, testMail, smtpProblem, transport } from './mail.js';
import { duckUpdate, startDuck, DUCK_RE, TOKEN_RE } from './duckdns.js';
import { testSmb, runBackup, listBackups, browseSmb, mkdirSmb, downloadBackup, readBackup, readBackupBuffer, backupDocs, restoreDocs, safetyBackup } from './backup.js';
import { createSync, HIST, baseId } from './ysync.js';
import { startTls } from './tls.js';
import { createUpdater, currentVersion } from './update.js';
import { createCloud, createTunnel } from './cloud.js';
import { lagAppvelger } from './appvelger.js';
import { createSkjoldAuth } from './skjold-auth.js';
import { lagGjest, gjestTillatt, GRENSER, GJEST_COOKIE, UGYLDIG, gjesteside } from './gjest.js';

const WEEK = 7 * 864e5;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLES = ['Kan redigere', 'Kan kommentere', 'Kan lese'];

export async function buildApp(cfg, { compile = compileTex, figures = renderFigures, fetchImpl = fetch, background = true, updaterOpts = {}, cloudOpts = {} } = {}) {
  const db = openDb(cfg.dataDir);
  ensureAdmin(db, cfg);
  const app = Fastify({ logger: background, bodyLimit: 50 * 1024 * 1024 });
  app.decorate('db', db);
  await app.register(fastifyWs);
  // Desktop-appen (Tauri) og mobilappen (Capacitor) kjører fra egen opprinnelse og trenger CORS.
  await app.register(fastifyCors, {
    origin: (o, cb) => cb(null, !o || /^(tauri:\/\/localhost|https?:\/\/tauri\.localhost|capacitor:\/\/localhost|https:\/\/localhost)$/.test(o)),
    credentials: true,
    exposedHeaders: ['x-compile-id', 'x-compile-ms']
  });

  // Admin-innstillinger: miljøvariabler er standard, lagrede endringer overstyrer.
  const CRON = { hourly: '0 * * * *', daily: '0 3 * * *', weekly: '0 3 * * 1' };
  const eff = k => {
    const v = { ...cfg[k], ...getSetting(db, k, {}) };
    // Klienten lagrer tidsplan og innhold som i skjemaet; serveren bruker cron og liste.
    if (k === 'smb') {
      if (v.schedule && CRON[v.schedule]) v.cron = CRON[v.schedule];
      if (v.incl) v.include = Object.keys(v.incl).filter(x => v.incl[x]);
      v.keep = Number(v.keep) || 14;
    }
    return v;
  };
  const serverUrl = req => cfg.publicUrl || (req ? `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers.host}` : '');

  // ---- Skjold Cloud ----
  // Tunnelen (cloudflared) kjører bare i drift, eller når en test gir en egen spawn.
  const cloudLog = [];
  const logCloud = x => { cloudLog.unshift({ t: Date.now(), ok: x.ok, txt: x.txt }); cloudLog.length = Math.min(cloudLog.length, 12); app.log.info({ cloud: x.txt }) };
  const tunnel = background || cloudOpts.spawnImpl ? createTunnel({ spawnImpl: cloudOpts.spawnImpl, bin: cloudOpts.bin, log: logCloud }) : null;
  let skjoldAuth = null;
  const cloud = createCloud({
    db, getSetting, setSetting, cfg, fetchImpl: cloudOpts.fetchImpl || fetchImpl, tunnel, log: logCloud, version: currentVersion().ver, pollMs: cloudOpts.pollMs, autoBaseMs: cloudOpts.autoBaseMs,
    // Rett etter koblingen: hent medlemmene, så de kan logge inn med Skjold.
    onPaired: () => { skjoldAuth?.syncMembers().catch(() => {}) }
  });
  // «Logg inn med Skjold» og medlemssynk (ved oppstart og hver time).
  skjoldAuth = createSkjoldAuth({ db, cloud, fetchImpl: cloudOpts.fetchImpl || fetchImpl, log: logCloud });

  // Delingslenker og invitasjoner (README §10), i denne rekkefølgen:
  // 1. Skjold-adressen når Skriv er koblet til Skjold Cloud og fjerntilgang er på.
  // 2. KOBLING_PUBLIC_URL.
  // 3. DuckDNS-adressen når den er på og skal brukes i lenker.
  // 4. Adressen forespørselen kom til.
  const linkBase = req => {
    const sk = cloud.linkUrl();
    if (sk) return { url: sk, ext: true, via: 'skjold' };
    if (cfg.publicUrl) return { url: cfg.publicUrl.replace(/\/$/, ''), ext: false, via: 'public' };
    const d = eff('duck');
    if (d.on && d.links !== false && d.domain && DUCK_RE.test(d.domain)) {
      const host = d.domain + '.duckdns.org';
      return { url: d.tls ? 'https://' + host + (cfg.httpsPort === 443 ? '' : ':' + cfg.httpsPort) : 'http://' + host + (cfg.extPort === 80 ? '' : ':' + cfg.extPort), ext: true, via: 'duck' };
    }
    return { url: serverUrl(req).replace(/\/$/, ''), ext: false, via: 'server' };
  };
  const publicUrl = req => linkBase(req).url;
  const docUrl = (req, id) => publicUrl(req) + '/?doc=' + id;

  // Gjester uten konto (gjest.js): informasjonskapselen skjold_gjest gir tilgang til de delte dokumentene, og ingenting annet.
  const gjest = lagGjest(db);
  const lesCookie = (req, navn) => ((req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + navn + '=([A-Za-z0-9_-]+)')) || [])[1] || '';
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req, reply) => {
    req.user = userFromToken(db, tokenOf(req));
    if (req.user) return;
    const g = gjest.fraCookie(lesCookie(req, GJEST_COOKIE));
    if (!g) return;
    req.user = g;
    if (!gjestTillatt(req.method, req.url)) return reply.code(403).send({ error: 'Som gjest har du bare tilgang til dokumentet som er delt med deg.' });
  });
  const authed = async (req, reply) => { if (!req.user) return reply.code(401).send({ error: 'Logg inn først.' }) };
  const admin = async (req, reply) => {
    if (!req.user) return reply.code(401).send({ error: 'Logg inn først.' });
    if (req.user.role !== 'admin') return reply.code(403).send({ error: 'Bare for administrator' });
  };
  const needRole = min => async (req, reply) => {
    const r = docRole(db, req.params.id, req.user);
    if (!r) return reply.code(req.user ? 404 : 401).send({ error: 'Fant ikke dokumentet.' });
    if (RANK[r] < RANK[min]) return reply.code(403).send({ error: 'Du har ikke tilgang til dette.' });
    req.docRole = r;
  };
  const setCookie = (reply, token, age = 30 * 86400) =>
    reply.header('set-cookie', `kobling=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`);
  const login = (reply, u, via = '') => {
    const token = newSession(db, u.id, via);
    setCookie(reply, token);
    return { token, user: publicUser(u, via) };
  };
  // Innstillinger › Server › TILGANG FOR ANDRE BRUKERE
  const access = () => ({ histOthers: true, ...getSetting(db, 'access', {}) });
  const histVisible = user => !!user && (user.role === 'admin' || access().histOthers !== false);
  const docTitle = id => (db.prepare('SELECT title FROM documents WHERE id = ?').get(id) || {}).title || '';

  // ---- sanntid (Yjs) ----
  const sync = createSync(db, {
    onComment: (docId, by, c) => {
      const smtp = eff('smtp');
      if (!smtp.notify || !c) return;
      const d = db.prepare('SELECT title, owner FROM documents WHERE id = ?').get(docId);
      if (!d) return;
      const url = publicUrl(null) + '/?doc=' + docId;
      db.prepare(`SELECT email FROM users WHERE id != ? AND (id = ? OR id IN (SELECT user_id FROM memberships WHERE doc_id = ?))`)
        .all(by.id, d.owner, docId)
        .forEach(o => sendMail(db, smtp, 'kommentar', o.email, commentMail({ from: by.name, docTitle: d.title, text: c.text, url }), [], { userId: by.id, docId, url }));
    }
  });

  // ---- konto ----
  app.get('/api/setup', async () => ({ needed: !db.prepare('SELECT 1 FROM users LIMIT 1').get() }));
  app.post('/api/setup', async (req, reply) => {
    if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) return reply.code(409).send({ error: 'Serveren er allerede satt opp.' });
    const { email, name, password } = req.body || {};
    if (!EMAIL_RE.test(String(email || ''))) return reply.code(400).send({ error: 'Skriv en gyldig e-postadresse.' });
    if (String(password || '').length < 8) return reply.code(400).send({ error: 'Passordet må ha minst 8 tegn.' });
    return login(reply, createUser(db, { email, name: name || email.split('@')[0], password, role: 'admin' }));
  });
  app.post('/api/login', async (req, reply) => {
    const { email, password } = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').toLowerCase());
    if (!u || !checkPass(String(password || ''), u.pass)) return reply.code(401).send({ error: 'Feil e-post eller passord.' });
    return login(reply, u);
  });
  app.post('/api/logout', async (req, reply) => {
    const t = tokenOf(req);
    if (t) db.prepare('DELETE FROM sessions WHERE token = ?').run(t);
    if (req.user?.gjest) { gjest.glem(lesCookie(req, GJEST_COOKIE), req.ip); return reply.header('set-cookie', gjestCookie(req, '', 0)).send({ ok: true }) }
    setCookie(reply, '', 0);
    return { ok: true };
  });
  // Appvelgeren («Skjold-tjenestene»): lenker rett til de andre tjenestene på kontoen (appvelger.js).
  const appvelger = lagAppvelger({ her: 'skriv', kobling: () => cloud.kobling(), fetch: cloudOpts.fetchImpl || fetchImpl });
  app.get('/api/apps', { preHandler: authed }, async () => appvelger.liste());
  app.get('/api/me', { preHandler: authed }, async req => ({ user: req.user, access: { histOthers: histVisible(req.user) } }));
  app.put('/api/me', { preHandler: authed }, async (req, reply) => {
    const { name, password, current, avatar } = req.body || {};
    if (name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).slice(0, 80), req.user.id);
    // Eget profilbilde (lite bilde som data-URL eller https-adresse). Tomt bilde går tilbake til bildet fra Skjold.
    if (typeof avatar === 'string') {
      const a = avatar.trim();
      if (a && !(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a) && a.length <= 400000) && !/^https:\/\/[^\s"'<>]{1,500}$/.test(a))
        return reply.code(400).send({ error: 'Bildet må være PNG, JPEG, WebP eller GIF og under 300 kB.' });
      if (a) db.prepare('UPDATE users SET avatar = ?, avatar_local = 1 WHERE id = ?').run(a, req.user.id);
      else db.prepare('UPDATE users SET avatar = skjold_picture, avatar_local = 0 WHERE id = ?').run(req.user.id);
    }
    if (password) {
      const u = db.prepare('SELECT pass FROM users WHERE id = ?').get(req.user.id);
      if (u.pass && !checkPass(String(current || ''), u.pass)) return reply.code(400).send({ error: 'Nåværende passord er feil.' });
      if (String(password).length < 8) return reply.code(400).send({ error: 'Passordet må ha minst 8 tegn.' });
      db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(hashPass(String(password)), req.user.id);
    }
    return { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id), req.user.skjold_session ? 'skjold' : '') };
  });

  // ---- Logg inn med Skjold (OIDC) ----
  const authOrigin = req => (req.headers.host ? `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers.host}` : cfg.publicUrl);
  // Bare relative adresser på denne serveren (ingen åpen videresending): «/?doc=…», ikke «//ond.example».
  const safeReturn = v => (typeof v === 'string' && v.length <= 2000 && /^\/(?![/\\])/.test(v) && !/[\u0000-\u001f\u007f]/.test(v) ? v : '');
  const skjoldFail = (reply, msg) => reply.redirect('/?skjold_feil=' + encodeURIComponent(msg));
  app.get('/api/auth/skjold/status', async () => ({ enabled: skjoldAuth.enabled() }));
  // iPhone- og iPad-appen (app=1): svaret går til skjoldskriv://innlogget?state=…&kode=… i stedet for en cookie.
  // Appen løser inn engangskoden med hemmeligheten (verifier) som bare den kjenner (som PKCE), så en annen app som
  // fanger adressen får ingenting. Koden gjelder i 3 minutter og kan brukes én gang.
  const APP_RETUR = 'skjoldskriv://innlogget';
  const appKoder = new Map();
  const b64 = /^[A-Za-z0-9_-]{16,128}$/;
  const appMerke = (state, utfordring) => `skriv-app:${state}:${utfordring}`;
  const lesAppMerke = v => { const m = /^skriv-app:([A-Za-z0-9_-]{16,128}):([A-Za-z0-9_-]{16,128})$/.exec(v || ''); return m ? { state: m[1], utfordring: m[2] } : null; };
  const ryddKoder = () => { const nå = Date.now(); for (const [k, v] of appKoder) if (v.utløper < nå) appKoder.delete(k); };
  // mode=link: koble Skjold til kontoen som er logget inn (Innstillinger › Konto).
  app.get('/api/auth/skjold/start', async (req, reply) => {
    const mode = req.query?.mode === 'link' ? 'link' : 'login';
    if (mode === 'link' && !req.user) return skjoldFail(reply, 'Logg inn først.');
    const iApp = req.query?.app === '1' && mode === 'login';
    if (iApp && !(b64.test(req.query?.state || '') && b64.test(req.query?.utfordring || ''))) return reply.code(400).send({ error: 'Mangler state eller utfordring.' });
    const returnTo = iApp ? appMerke(req.query.state, req.query.utfordring) : mode === 'login' ? safeReturn(req.query?.return_to) : '';
    try {
      return reply.redirect(await skjoldAuth.start({ origin: authOrigin(req), mode, userId: req.user?.id || '', returnTo, metode: req.query?.metode, passkey: req.query?.passkey === '1' }));
    } catch (e) {
      if (!(e instanceof skjoldAuth.SkjoldError)) app.log.error(e);
      return skjoldFail(reply, e instanceof skjoldAuth.SkjoldError ? e.message : 'Kunne ikke starte innloggingen med Skjold.');
    }
  });
  app.get('/api/auth/skjold/callback', async (req, reply) => {
    const q = req.query || {};
    try {
      const r = await skjoldAuth.callback({ code: q.code, state: q.state, error: q.error, currentUserId: req.user?.id || '' });
      // Ny økt startet med Skjold. Ved kobling erstattes den gamle økten.
      const old = tokenOf(req);
      if (r.linked && old) db.prepare('DELETE FROM sessions WHERE token = ?').run(old);
      const iApp = !r.linked && lesAppMerke(r.returnTo);
      if (iApp) {
        ryddKoder();
        const kode = randomBytes(24).toString('base64url');
        appKoder.set(kode, { token: newSession(db, r.user.id, 'skjold'), userId: r.user.id, utfordring: iApp.utfordring, utløper: Date.now() + 3 * 60000 });
        return reply.redirect(`${APP_RETUR}?state=${iApp.state}&kode=${kode}`);
      }
      setCookie(reply, newSession(db, r.user.id, 'skjold'));
      return reply.redirect(r.linked ? '/?skjold=koblet' : r.returnTo || '/');
    } catch (e) {
      if (!(e instanceof skjoldAuth.SkjoldError)) app.log.error(e);
      return skjoldFail(reply, e instanceof skjoldAuth.SkjoldError ? e.message : 'Innloggingen med Skjold feilet.');
    }
  });
  // Appen løser inn engangskoden: { kode, verifier } → { token, user }. sha256(verifier) må være utfordringen fra starten.
  app.post('/api/auth/skjold/innlos', async (req, reply) => {
    ryddKoder();
    const { kode, verifier } = req.body || {};
    const k = typeof kode === 'string' ? appKoder.get(kode) : null;
    if (!k || typeof verifier !== 'string' || verifier.length > 256) return reply.code(400).send({ error: 'Innloggingen er utløpt. Prøv igjen.' });
    const fasit = Buffer.from(k.utfordring), svar = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
    if (fasit.length !== svar.length || !timingSafeEqual(fasit, svar)) return reply.code(400).send({ error: 'Innloggingen passet ikke. Prøv igjen.' });
    appKoder.delete(kode);
    return { token: k.token, user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(k.userId), 'skjold') };
  });
  // E-poster jeg har sendt (SISTE E-POSTER i delingspanelet)
  app.get('/api/mails', { preHandler: authed }, async req =>
    db.prepare(`SELECT id, kind, to_addr, subject, status, created, doc_id, url, body, attachments FROM mail_log
      WHERE user_id = ? AND kind IN ('invite', 'doc') ORDER BY id DESC LIMIT 30`).all(req.user.id));

  // ---- dokumenter ----
  app.get('/api/docs', { preHandler: authed }, async req => req.user.gjest
    ? Object.entries(req.user.gjest.docs).map(([id, role]) => ({ ...sync.readDoc(id), id, role, updated: (db.prepare('SELECT updated FROM documents WHERE id = ?').get(id) || {}).updated }))
    : db.prepare(`
    SELECT d.id, d.data, d.updated, CASE WHEN d.owner = ? THEN 'Eier' ELSE m.role END AS role
    FROM documents d LEFT JOIN memberships m ON m.doc_id = d.id AND m.user_id = ?
    WHERE d.owner = ? OR m.user_id IS NOT NULL ORDER BY d.updated DESC`).all(req.user.id, req.user.id, req.user.id)
    .map(r => ({ ...JSON.parse(r.data), id: r.id, role: r.role, updated: r.updated })));
  app.post('/api/docs', { preHandler: authed }, async req => {
    const doc = req.body?.doc || {};
    const id = randomUUID();
    db.prepare('INSERT INTO documents (id, owner, title, data, updated) VALUES (?, ?, ?, ?, ?)')
      .run(id, req.user.id, doc.title || 'Uten tittel', JSON.stringify({ ...doc, id, blocks: doc.blocks || [] }), Date.now());
    return { id };
  });
  app.get('/api/docs/:id', { preHandler: needRole('Kan lese') }, async req => ({ doc: sync.readDoc(req.params.id), role: req.docRole }));
  app.delete('/api/docs/:id', { preHandler: needRole('Eier') }, async req => {
    for (const t of ['memberships', 'invites', 'ydocs', 'figs']) db.prepare(`DELETE FROM ${t} WHERE doc_id = ?`).run(req.params.id);
    db.prepare('DELETE FROM ydocs WHERE doc_id = ?').run(req.params.id + HIST);
    db.prepare('DELETE FROM documents WHERE id = ?').run(req.params.id);
    return { ok: true };
  });

  // ---- deling ----
  app.get('/api/docs/:id/people', { preHandler: needRole('Kan lese') }, async req => ({
    people: db.prepare(`SELECT u.id, u.name, u.email, u.avatar AS picture, (u.skjold_sub IS NOT NULL) AS skjold, CASE WHEN d.owner = u.id THEN 'Eier' ELSE m.role END AS role FROM documents d
      JOIN users u ON u.id = d.owner OR u.id IN (SELECT user_id FROM memberships WHERE doc_id = d.id)
      LEFT JOIN memberships m ON m.doc_id = d.id AND m.user_id = u.id WHERE d.id = ? ORDER BY CASE WHEN d.owner = u.id THEN 0 ELSE 1 END, u.name`).all(req.params.id).map(p => ({ ...p, skjold: !!p.skjold })),
    invites: db.prepare(`SELECT email, role, expires FROM invites WHERE doc_id = ? AND accepted IS NULL AND expires > ?
      AND email NOT IN (SELECT u.email FROM users u JOIN memberships m ON m.user_id = u.id WHERE m.doc_id = ?)`).all(req.params.id, Date.now(), req.params.id),
    invitasjoner: req.user?.gjest ? [] : gjest.liste(req.params.id),
    linkRole: db.prepare('SELECT link_role FROM documents WHERE id = ?').get(req.params.id).link_role,
    smtpReady: !smtpProblem(eff('smtp')),
    link: linkBase(req)
  }));
  app.post('/api/docs/:id/invites', { preHandler: needRole('Kan redigere') }, async (req, reply) => {
    const email = String(req.body?.email || '').trim().toLowerCase(), role = req.body?.role || 'Kan redigere';
    if (!EMAIL_RE.test(email)) return reply.code(400).send({ error: 'Skriv en gyldig e-postadresse.' });
    if (!ROLES.includes(role)) return reply.code(400).send({ error: 'Ukjent rolle.' });
    if (req.user?.gjest) return reply.code(403).send({ error: 'Gjester kan ikke invitere andre.' });
    const existing = db.prepare('SELECT id, name FROM users WHERE email = ?').get(email);
    // Uten konto på serveren: gjesteinvitasjon (bare navn, ingen konto, gjelder bare dette dokumentet).
    if (!existing) {
      if (!req.user) return reply.code(401).send({ error: 'Logg inn først.' });
      const inv = gjest.lag({ docId: req.params.id, email, rolle: role, av: req.user.id, melding: req.body?.message, dager: req.body?.dager });
      const url = gjesteUrl(req, inv);
      const epost = req.body?.sendMail === false ? { sent: false, reason: 'ikke_bedt_om' } : await sendInvitasjon(req, inv, url);
      return { url, invitasjon: gjest.liste(req.params.id).find(i => i.id === inv.id), email: epost, mail: { ok: epost.sent, queued: epost.reason === 'ikke_satt_opp', error: epost.sent ? '' : epost.melding || '' }, existing: null };
    }
    const code = randomBytes(9).toString('base64url');
    db.prepare('INSERT INTO invites (code, doc_id, email, role, invited_by, expires) VALUES (?, ?, ?, ?, ?, ?)').run(code, req.params.id, email, role, req.user?.id || '', Date.now() + WEEK);
    if (existing) db.prepare('INSERT INTO memberships (doc_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT(doc_id, user_id) DO UPDATE SET role = excluded.role').run(req.params.id, existing.id, role);
    const url = publicUrl(req) + '/i/' + code;
    let mail = null;
    if (req.body?.sendMail !== false) {
      mail = await sendMail(db, eff('smtp'), 'invite', email,
        inviteMail({ from: req.user?.name || 'Noen', docTitle: docTitle(req.params.id), role, url, message: req.body?.message }), [],
        { userId: req.user?.id, docId: req.params.id, url, body: req.body?.message });
    }
    return { url, code, mail, existing: existing ? existing.name : null };
  });
  app.put('/api/docs/:id/people/:uid', { preHandler: needRole('Eier') }, async (req, reply) => {
    const role = req.body?.role;
    if (role === 'Fjern') db.prepare('DELETE FROM memberships WHERE doc_id = ? AND user_id = ?').run(req.params.id, req.params.uid);
    else if (ROLES.includes(role)) db.prepare('UPDATE memberships SET role = ? WHERE doc_id = ? AND user_id = ?').run(role, req.params.id, req.params.uid);
    else return reply.code(400).send({ error: 'Ukjent rolle.' });
    return { ok: true };
  });
  app.put('/api/docs/:id/link', { preHandler: needRole('Eier') }, async req => {
    const role = ROLES.includes(req.body?.role) ? req.body.role : 'none';
    db.prepare('UPDATE documents SET link_role = ? WHERE id = ?').run(role, req.params.id);
    return { linkRole: role };
  });
  app.post('/api/docs/:id/send', { preHandler: needRole('Kan lese') }, async (req, reply) => {
    const { to, subject, message, attachments = [] } = req.body || {};
    const list = String(to || '').split(/[,;\s]+/).filter(Boolean);
    if (!list.length || list.some(x => !EMAIL_RE.test(x))) return reply.code(400).send({ error: 'Skriv en gyldig e-postadresse.' });
    const url = docUrl(req, req.params.id);
    const mail = sharedMail({ from: req.user?.name || 'Noen', docTitle: docTitle(req.params.id), url, message });
    if (subject) mail.subject = subject;
    const att = attachments.map(a => ({ filename: a.name, content: Buffer.from(a.b64, 'base64') }));
    const results = [];
    for (const x of list) results.push(await sendMail(db, eff('smtp'), 'doc', x, mail, att, { userId: req.user?.id, docId: req.params.id, url, body: message }));
    return { ok: results.every(r => r.ok), queued: results.some(r => r.queued), error: results.find(r => r.error)?.error };
  });

  // ---- Gjesteinvitasjoner (gjest.js, docs/epost.md i skjold-repoet) ----
  const grense = Object.fromEntries(Object.entries(GRENSER).map(([k, f]) => [k, f()]));
  // Lenken bruker bare den offentlige adressen (Skjold-adressen eller KOBLING_PUBLIC_URL) når den er kjent.
  const gjesteUrl = (req, inv) => publicUrl(req) + '/g/' + gjest.lagNokkel(inv);
  const erHttps = req => (req.headers['x-forwarded-proto'] || req.protocol) === 'https';
  const gjestCookie = (req, verdi, alder) => `${GJEST_COOKIE}=${verdi}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${alder}${erHttps(req) ? '; Secure' : ''}`;
  const epostOppsett = () => { const m = eff('smtp'); return smtpProblem(m) ? null : { oppsett: 'smtp', fra: m.from || m.user } };
  async function sendInvitasjon(req, inv, url) {
    if (!epostOppsett()) return { sent: false, reason: 'ikke_satt_opp' };
    if (!grense.sendPerBruker.tell(req.user.id) || !grense.sendPerMottaker.tell(inv.email)) return { sent: false, reason: 'rate_limited' };
    const r = await sendMail(db, eff('smtp'), 'invite', inv.email,
      gjestMail({ fra: req.user.name, tittel: docTitle(inv.doc_id), rolle: inv.rolle, url, melding: inv.melding, utloper: inv.utloper }), [],
      { userId: req.user.id, docId: inv.doc_id, url, body: inv.melding });
    if (!r.ok) return { sent: false, reason: 'smtp_feil' };
    db.prepare('UPDATE invitasjoner SET sendt_at = ? WHERE id = ?').run(Date.now(), inv.id);
    gjest.logg(inv.id, 'sendt', req.ip);
    return { sent: true, via: 'smtp' };
  }
  app.get('/api/epost', { preHandler: authed }, async () => epostOppsett() || { oppsett: null });
  app.get('/api/docs/:id/invitasjoner', { preHandler: needRole('Kan redigere') }, async req => ({ invitasjoner: gjest.liste(req.params.id) }));
  // Eieren av dokumentet eller den som inviterte kan sende på nytt og fjerne tilgangen.
  const minInvitasjon = async (req, reply) => {
    const inv = gjest.hent(req.params.id);
    if (!req.user || req.user.gjest) return reply.code(401).send({ error: 'Logg inn først.' });
    if (!inv || inv.trukket || (inv.invitert_av !== req.user.id && docRole(db, inv.doc_id, req.user) !== 'Eier')) return reply.code(404).send({ error: 'Fant ikke invitasjonen.' });
    req.inv = inv;
  };
  app.post('/api/invitasjoner/:id/send', { preHandler: minInvitasjon }, async (req, reply) => {
    if (!grense.sendIgjen.tell(req.inv.id)) return reply.code(429).send({ error: 'Invitasjonen er sendt mange ganger i dag. Prøv igjen i morgen.' });
    if (typeof req.body?.message === 'string') db.prepare('UPDATE invitasjoner SET melding = ? WHERE id = ?').run(req.body.message.slice(0, 500), req.inv.id);
    const inv = gjest.hent(req.inv.id), url = gjesteUrl(req, inv);
    return { url, email: await sendInvitasjon(req, inv, url) };
  });
  app.delete('/api/invitasjoner/:id', { preHandler: minInvitasjon }, async req => { gjest.trekk(req.inv.id, req.ip); return { ok: true } });
  // Gjesten: nøkkelen sendes i kroppen, aldri i adressen til et API-kall.
  const sjekkNokkel = (req, reply) => {
    const inv = gjest.lesNokkel(req.body?.nokkel);
    if (!inv) { if (!grense.feilPerIp.tell(req.ip)) reply.code(429).send({ error: 'For mange forsøk. Prøv igjen senere.' }); else reply.code(410).send({ error: UGYLDIG }); return null }
    return inv;
  };
  app.post('/api/gjest/info', async (req, reply) => {
    const inv = sjekkNokkel(req, reply);
    if (!inv) return reply;
    const eier = db.prepare('SELECT name FROM users WHERE id = ?').get(inv.invitert_av);
    const meg = req.user?.gjest && req.user.gjest.docs[inv.doc_id] ? req.user.name : '';
    return { tjeneste: 'skriv', tittel: docTitle(inv.doc_id) || 'Uten tittel', type: 'dokument', eier: eier?.name || 'Noen', rolle: inv.rolle, utloper: inv.utloper, ...(meg ? { navn: meg } : {}) };
  });
  app.post('/api/gjest/apne', async (req, reply) => {
    const inv = sjekkNokkel(req, reply);
    if (!inv) return reply;
    const navn = String(req.body?.navn || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    if (navn.length < 1 || navn.length > 60) return reply.code(400).send({ error: 'Skriv inn navnet ditt (høyst 60 tegn).' });
    if (!grense.apnePerInv.tell(inv.id) || !grense.apnePerIp.tell(req.ip)) return reply.code(429).send({ error: 'For mange forsøk. Prøv igjen senere.' });
    const rå = gjest.åpne(inv, navn, lesCookie(req, GJEST_COOKIE), req.ip);
    reply.header('set-cookie', gjestCookie(req, rå, Math.max(60, Math.floor((inv.utloper - Date.now()) / 1000))));
    // Hvor gjesten sendes, regnes ut her fra invitasjonen, aldri fra en parameter.
    return { til: '/?doc=' + encodeURIComponent(inv.doc_id) };
  });
  app.post('/api/gjest/glem', async (req, reply) => {
    gjest.glem(lesCookie(req, GJEST_COOKIE), req.ip);
    return reply.header('set-cookie', gjestCookie(req, '', 0)).send({ ok: true });
  });
  app.get('/g/*', async (req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').header('referrer-policy', 'no-referrer').send(gjesteside()));

  // Invitasjonslenke: gyldig 7 dager, virker uten konto (oppretter konto uten passord).
  app.get('/i/:code', async (req, reply) => {
    const inv = db.prepare('SELECT * FROM invites WHERE code = ?').get(req.params.code);
    if (!inv || inv.expires < Date.now()) return reply.code(410).type('text/html; charset=utf-8')
      .send('<!doctype html><meta charset="utf-8"><title>Skjold Skriv</title><body style="font-family:Sora,sans-serif;background:#0b0b0c;color:#f2f2ee;padding:48px"><b style="letter-spacing:3.5px">SKJOLD</b> <span style="font-weight:300;color:#f0c46a">Skriv</span><p>Invitasjonen er utløpt eller finnes ikke. Be om en ny lenke.</p>');
    let u = db.prepare('SELECT * FROM users WHERE email = ?').get(inv.email);
    if (!u) u = createUser(db, { email: inv.email, name: inv.email.split('@')[0] });
    if (!db.prepare('SELECT 1 FROM documents WHERE id = ? AND owner = ?').get(inv.doc_id, u.id))
      db.prepare('INSERT INTO memberships (doc_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT(doc_id, user_id) DO UPDATE SET role = excluded.role').run(inv.doc_id, u.id, inv.role);
    db.prepare('UPDATE invites SET accepted = ? WHERE code = ?').run(Date.now(), inv.code);
    setCookie(reply, newSession(db, u.id));
    return reply.redirect('/?doc=' + inv.doc_id);
  });

  // ---- kompilering + SyncTeX ----
  const cache = compileCache(), logs = new Map(), figStore = figureStore(join(cfg.dataDir, 'figs'));
  // Kø: én kompilering om gangen per bruker og fire i alt. De andre venter. Venter for mange, gis 429,
  // så én bruker ikke kan holde serveren opptatt.
  const alle = kø(4), perBruker = new Map();
  app.post('/api/compile', { preHandler: authed }, async (req, reply) => {
    const { tex, files, engine, doc, figs: only } = req.body || {};
    if (typeof tex !== 'string' || !tex.includes('\\documentclass')) return reply.code(400).send({ error: 'Mangler LaTeX-kilde.' });
    const hvem = req.user?.id ?? 'gjest';
    const min = perBruker.get(hvem) || perBruker.set(hvem, kø(1)).get(hvem);
    if (min.venter() >= 4 || alle.venter() >= 24) return reply.code(429).send({ error: 'Serveren kompilerer allerede. Vent litt og prøv igjen.' });
    await min.inn();
    try {
      await alle.inn();
      try { return await kompiler(req, reply, { tex, files, engine, doc, only }) } finally { alle.ut() }
    } finally { min.ut(); if (min.tom()) perBruker.delete(hvem) }
  });
  async function kompiler(req, reply, { tex, files, engine, doc, only }) {
    // Figurene til forhåndsvisningen tegnes samtidig med PDF-en, bare for dokumenter brukeren har tilgang til.
    const docId = typeof doc === 'string' && docRole(db, doc, req.user) ? doc : null;
    const [r, fg] = await Promise.all([
      compile({ tex, files, engine, keep: true }),
      docId ? figures({ tex, files, engine, store: figStore, only }).catch(e => ({ figs: {}, errors: [{ message: e.message, line: null, hint: '' }] })) : { figs: {}, errors: [] }
    ]);
    const add = db.prepare('INSERT OR IGNORE INTO figs (doc_id, hash) VALUES (?, ?)');
    for (const [h, st] of Object.entries(fg.figs)) if (st === 'ok') add.run(docId, h);
    if (!r.ok) return reply.code(422).send({ errors: r.errors, warnings: r.warnings || [], figs: fg.figs, figErrors: fg.errors, log: r.log.slice(-20000), ms: r.ms });
    reply.header('x-compile-ms', String(r.ms));
    if (r.dir) {
      const cid = cache.put(r.dir);
      logs.set(cid, { warnings: r.warnings || [], figs: fg.figs, figErrors: fg.errors });
      if (logs.size > 24) logs.delete(logs.keys().next().value);
      reply.header('x-compile-id', cid);
    }
    return reply.type('application/pdf').send(r.pdf);
  }
  // Advarsler og figurstatus fra siste vellykkede kompilering (PDF-svaret har ikke plass til dem)
  app.get('/api/compile/:cid/log', { preHandler: authed }, async req => logs.get(req.params.cid) || { warnings: [], figs: {}, figErrors: [] });
  // Figurbilder: samme tilgangskontroll som dokumentet
  app.get('/api/docs/:id/fig/:file', { preHandler: needRole('Kan lese') }, async (req, reply) => {
    const h = String(req.params.file).replace(/\.svg$/, '');
    if (!figStore.has(h) || !db.prepare('SELECT 1 FROM figs WHERE doc_id = ? AND hash = ?').get(req.params.id, h)) return reply.code(404).send({ error: 'Fant ikke figuren.' });
    // SVG kan inneholde rå markup fra \\special; skript stoppes av CSP om noen åpner filen direkte.
    return reply.type('image/svg+xml').header('cache-control', 'private, max-age=31536000, immutable')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'").header('x-content-type-options', 'nosniff')
      .send(await figStore.read(h));
  });
  app.post('/api/compile/:cid/edit', { preHandler: authed }, async (req, reply) => {
    const dir = cache.get(req.params.cid);
    if (!dir) return reply.code(404).send({ error: 'Kompiler på nytt.' });
    const { page, x, y } = req.body || {};
    return { line: await synctexEdit(dir, Number(page), Number(x), Number(y)) };
  });
  app.post('/api/compile/:cid/view', { preHandler: authed }, async (req, reply) => {
    const dir = cache.get(req.params.cid);
    if (!dir) return reply.code(404).send({ error: 'Kompiler på nytt.' });
    return { boxes: await synctexView(dir, Number(req.body?.line)) };
  });

  // ---- administrasjon (kun admin) ----
  const ADMIN_KEYS = ['duck', 'smb', 'smtp', 'deploy', 'access', 'update'];
  const adminState = () => Object.fromEntries(ADMIN_KEYS.map(k => [k, eff(k)]));
  const duckLog = [];
  let backupRun = null;
  app.get('/api/admin/settings', { preHandler: admin }, async () => ({
    ...adminState(), duckLog, backupRun, version: currentVersion(), updateMode: updater.mode(),
    users: db.prepare("SELECT COUNT(*) AS n, SUM(role = 'admin') AS admins FROM users").get()
  }));
  app.put('/api/admin/settings', { preHandler: admin }, async (req, reply) => {
    const body = req.body || {};
    if (body.duck?.domain && !DUCK_RE.test(body.duck.domain)) return reply.code(400).send({ error: 'Subdomenet kan bare ha små bokstaver, tall og bindestrek.' });
    if (body.duck?.token && !TOKEN_RE.test(body.duck.token)) return reply.code(400).send({ error: 'Token må være en UUID.' });
    for (const k of ADMIN_KEYS) if (body[k] && typeof body[k] === 'object') setSetting(db, k, { ...getSetting(db, k, {}), ...body[k] });
    reschedule();
    if (body.access && body.access.histOthers === false) sync.closeHistoryFor(u => !u || u.role !== 'admin');
    return adminState();
  });
  app.get('/api/admin/users', { preHandler: admin }, async () => db.prepare('SELECT id, email, name, role, created, avatar AS picture, skjold_sub IS NOT NULL AS skjold FROM users ORDER BY created').all()
    .map(u => ({ ...u, skjold: !!u.skjold })));
  app.post('/api/admin/users/skjold-sync', { preHandler: admin }, async () => {
    const r = await skjoldAuth.syncMembers();
    return { ok: r.ok, count: r.count };
  });
  app.post('/api/admin/users', { preHandler: admin }, async (req, reply) => {
    const { email, name, password, role } = req.body || {};
    if (!EMAIL_RE.test(String(email || ''))) return reply.code(400).send({ error: 'Skriv en gyldig e-postadresse.' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(String(email).toLowerCase())) return reply.code(409).send({ error: 'Brukeren finnes allerede.' });
    return createUser(db, { email, name: name || email.split('@')[0], password, role: role === 'admin' ? 'admin' : 'user' });
  });
  app.post('/api/admin/duckdns/update', { preHandler: admin }, async () => {
    const r = await duckUpdate(eff('duck'), fetchImpl);
    duckLog.unshift({ t: Date.now(), ok: r.ok, txt: r.msg, ip: r.ip || '' });
    duckLog.length = Math.min(duckLog.length, 12);
    return { ...r, log: duckLog };
  });
  // Skjold Cloud: kobling med kode, fjerntilgang (Skjold-adressen) og frakobling. Hemmeligheter sendes aldri hit.
  const origin = req => { const h = req.headers.host; return h ? `${req.headers['x-forwarded-proto'] || req.protocol}://${h}` : '' };
  const cloudState = () => ({ ...cloud.status(), log: cloudLog, link: linkBase(null) });
  app.get('/api/admin/cloud', { preHandler: admin }, async () => cloudState());
  app.get('/api/admin/cloud/pair', { preHandler: admin }, async () => cloudState());
  app.post('/api/admin/cloud/pair', { preHandler: admin }, async (req, reply) => {
    if (cloud.connected()) return reply.code(409).send({ error: 'Skriv er allerede koblet til Skjold Cloud. Koble fra først.' });
    const r = await cloud.startPair({ name: req.body?.name, extraUrls: [origin(req)] });
    if (!r.ok) return reply.code(r.status >= 400 ? r.status : 502).send({ error: r.error });
    return cloudState();
  });
  app.delete('/api/admin/cloud/pair', { preHandler: admin }, async () => { cloud.cancelPair(); return cloudState() });
  app.post('/api/admin/cloud/remote', { preHandler: admin }, async (req, reply) => {
    const r = await cloud.setRemote({ enabled: !!req.body?.enabled, name: req.body?.name });
    if (!r.ok) return reply.code(r.status).send({ error: r.error });
    return cloudState();
  });
  app.delete('/api/admin/cloud', { preHandler: admin }, async () => ({ ...(await cloud.disconnect()), ...cloudState() }));
  // Koblingsnøkkel for automatisk kobling. Lagres på serveren og sendes aldri tilbake (bare de fire siste tegnene).
  app.post('/api/admin/cloud/key', { preHandler: admin }, async (req, reply) => {
    if (cfg.cloudKey) return reply.code(409).send({ error: 'Nøkkelen er satt med SKJOLD_CLOUD_KEY og kan bare byttes der.' });
    const r = await cloud.setKey(req.body?.key);
    if (!r.ok) return reply.code(r.status).send({ error: r.error });
    return cloudState();
  });
  app.delete('/api/admin/cloud/key', { preHandler: admin }, async (req, reply) => {
    if (cfg.cloudKey) return reply.code(409).send({ error: 'Nøkkelen er satt med SKJOLD_CLOUD_KEY og kan bare fjernes der.' });
    await cloud.setKey('');
    return cloudState();
  });
  app.post('/api/admin/smtp/test', { preHandler: admin }, async req => {
    const m = eff('smtp'), p = smtpProblem(m);
    if (p) return { ok: false, msg: p };
    try { await transport(m).verify() } catch (e) { return { ok: false, msg: 'Kunne ikke koble til: ' + e.message } }
    const to = req.user.email;
    const r = await sendMail(db, m, 'test', to, testMail(publicUrl(req)), [], { userId: req.user.id, url: publicUrl(req) });
    return r.ok ? { ok: true, msg: `Koblet til ${m.host}:${m.port} med ${String(m.sec).toUpperCase()} som ${m.user || '(ingen bruker)'}. Test-e-post sendt til ${to}.` } : { ok: false, msg: r.error };
  });
  app.get('/api/admin/mail-log', { preHandler: admin }, async () => db.prepare('SELECT * FROM mail_log ORDER BY id DESC LIMIT 100').all());
  app.post('/api/admin/backup/test', { preHandler: admin }, async () => testSmb(eff('smb')));
  app.post('/api/admin/backup/run', { preHandler: admin }, async (req, reply) => {
    if (backupRun) return reply.code(409).send({ error: 'En backup kjører allerede.' });
    sync.flushAll();
    backupRun = { pct: 0, step: '' };
    runBackup(db, eff('smb'), (step, pct) => { backupRun = { step, pct } })
      .then(r => { backupRun = null; lastBackup = r })
      .catch(e => { backupRun = null; lastBackup = { ok: false, msg: e.message } });
    return { started: true };
  });
  let lastBackup = null;
  // Mappevelgeren bruker verdiene i skjemaet (de er ikke nødvendigvis lagret ennå); passordet hentes fra lagret oppsett om det mangler.
  const smbFrom = b => { const saved = eff('smb'); return { ...saved, ...Object.fromEntries(['host', 'user', 'pass', 'domain', 'ver'].filter(k => typeof b[k] === 'string').map(k => [k, b[k].trim ? (k === 'pass' ? b[k] : b[k].trim()) : b[k]])) } };
  app.post('/api/admin/smb/browse', { preHandler: admin }, async req => browseSmb(smbFrom(req.body || {}), req.body?.share, req.body?.path || ''));
  app.post('/api/admin/smb/mkdir', { preHandler: admin }, async req => mkdirSmb(smbFrom(req.body || {}), req.body?.share, req.body?.path || '', String(req.body?.name || '').trim()));
  app.get('/api/admin/backup/status', { preHandler: admin }, async () => ({ run: backupRun, last: lastBackup }));
  app.get('/api/admin/backups', { preHandler: admin }, async () => listBackups(eff('smb')));
  app.get('/api/admin/backups/:name', { preHandler: admin }, async (req, reply) => {
    const buf = await downloadBackup(eff('smb'), req.params.name);
    if (!buf) return reply.code(404).send({ error: 'Fant ikke backupen.' });
    return reply.type('application/zstd').header('content-disposition', `attachment; filename="${req.params.name}"`).send(buf);
  });
  // Gjenoppretting (README §10): backup fra sharen eller fil, «Slå sammen» / «Erstatt alt», utvalg per dokument
  // og sikkerhetskopi av nåværende tilstand først.
  const uploads = new Map();
  const dumpFor = async name => uploads.get(name)?.dump || readBackup(eff('smb'), name);
  app.get('/api/admin/backups/:name/docs', { preHandler: admin }, async (req, reply) => {
    const dump = await dumpFor(req.params.name);
    if (!dump) return reply.code(404).send({ error: 'Fant ikke backupen.' });
    return { name: req.params.name, docs: backupDocs(db, dump) };
  });
  app.post('/api/admin/backups/upload', { preHandler: admin }, async (req, reply) => {
    const { name = 'backup.json', b64 } = req.body || {};
    const dump = typeof b64 === 'string' ? await readBackupBuffer(Buffer.from(b64, 'base64'), String(name)) : null;
    if (!dump || !Array.isArray(dump.documents)) return reply.code(400).send({ error: 'Filen er ikke en gyldig backup fra Skjold Skriv' });
    const id = 'fil-' + randomBytes(6).toString('hex');
    uploads.set(id, { dump, name: String(name).slice(0, 120) });
    if (uploads.size > 4) uploads.delete(uploads.keys().next().value);
    return { id, name: String(name).slice(0, 120), docs: backupDocs(db, dump) };
  });
  app.post('/api/admin/backups/:name/restore', { preHandler: admin }, async (req, reply) => {
    const { mode = 'merge', ids, safety = true } = req.body || {};
    if (!['merge', 'replace'].includes(mode)) return reply.code(400).send({ error: 'Ukjent modus.' });
    if (ids !== undefined && (!Array.isArray(ids) || !ids.length)) return reply.code(400).send({ error: 'Velg minst ett dokument.' });
    const dump = await dumpFor(req.params.name);
    if (!dump) return reply.code(404).send({ ok: false, msg: 'Fant ikke backupen.' });
    sync.flushAll();
    let safe = null;
    if (safety) {
      safe = await safetyBackup(db, eff('smb'), cfg.dataDir);
      if (!safe.ok) return { ok: false, msg: 'Sikkerhetskopien feilet, ingenting er endret: ' + safe.msg };
    }
    const n = restoreDocs(db, dump, { mode, ids, owner: req.user.id });
    sync.reset();
    return { ok: true, restored: n, safety: safe && safe.name };
  });

  // ---- oppdatering av serveren ----
  const updater = createUpdater({
    cfg, db, sync, eff, fetchImpl, ...updaterOpts,
    saveSettings: p => setSetting(db, 'update', { ...getSetting(db, 'update', {}), ...p }),
    backup: (smb, suffix) => runBackup(db, smb, () => {}, suffix),
    log: x => app.log.info({ update: x })
  });
  app.get('/api/admin/update', { preHandler: admin }, async () => ({ ...updater.status(), mode: updater.mode(), settings: eff('update') }));
  app.post('/api/admin/update/check', { preHandler: admin }, async (req, reply) => {
    try { return await updater.check(req.body?.channel) } catch (e) { return reply.code(502).send({ error: e.message }) }
  });
  app.post('/api/admin/update/run', { preHandler: admin }, async (req, reply) => {
    if (req.body?.rollback) {
      const u = eff('update');
      if (!u.prev || !u.prevRef) return reply.code(400).send({ error: 'Det finnes ingen tidligere versjon å gå tilbake til.' });
      return updater.start({ tag: u.prevRef, ver: u.prev, rollback: true });
    }
    let found;
    try { ({ found } = await updater.check()) } catch (e) { return reply.code(502).send({ error: e.message }) }
    if (!found) return { ok: false, msg: 'Du har allerede nyeste versjon.' };
    return updater.start({ tag: found.tag, ver: found.ver });
  });
  app.get('/api/admin/update/status', { preHandler: admin }, async () => updater.status());

  app.get('/sync/:id', { websocket: true }, (socket, req) => {
    const room = req.params.id, docId = baseId(room);
    const role = docRole(db, docId, req.user);
    if (!req.user && !role) { socket.close(4401, 'Logg inn først'); return }
    if (!role) { socket.close(4403, 'Ingen tilgang'); return }
    if (room !== docId && !histVisible(req.user)) { socket.close(4403, 'Historikk er slått av'); return }
    sync.handle(socket, room, req.user || { id: null, name: 'Gjest' }, role);
  });

  // ---- web-klienten ----
  app.get('/api/health', async () => ({ ok: true, version: currentVersion().ver }));
  // Hunspell-ordbøker til stavekontrollen i nettleseren (Sjekk-fanen). Lastes som data, ikke kode.
  const DICT = { nb: 'dictionary-nb', en: 'dictionary-en' };
  app.get('/dict/:file', async (request, reply) => {
    const m = /^(nb|en)\.(aff|dic)$/.exec(request.params.file);
    if (!m) return reply.code(404).send({ error: 'Finnes ikke.' });
    let dir;
    try { dir = dirname(fileURLToPath(import.meta.resolve(DICT[m[1]]))) } catch { return reply.code(404).send({ error: 'Ordboken er ikke installert.' }) }
    return reply.type('text/plain; charset=utf-8').header('cache-control', 'public, max-age=604800').send(createReadStream(join(dir, 'index.' + m[2])));
  });
  if (cfg.webDir && existsSync(cfg.webDir)) {
    await app.register(fastifyStatic, { root: cfg.webDir });
    app.setNotFoundHandler((req, reply) => req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Finnes ikke.' }) : reply.sendFile('index.html'));
  }

  // ---- bakgrunnsjobber ----
  let job = null, updJob = null, updWait = null, stopDuck = null, tls = null;
  // Automatisk oppdatering kl. 02/04/06: brukerne varsles 5 minutter før
  async function autoUpdate() {
    try {
      const { found } = await updater.check();
      if (!found) return;
      const u = eff('update');
      if (u.notify !== false) sync.notice('Serveren oppdateres til ' + found.ver + ' om 5 minutter. Endringene dine lagres.');
      clearTimeout(updWait);
      updWait = setTimeout(() => updater.start({ tag: found.tag, ver: found.ver }).then(r => app.log.info({ autoUpdate: r })), u.notify !== false ? 5 * 60000 : 0);
    } catch (e) { app.log.warn({ autoUpdate: e.message }) }
  }
  function reschedule() {
    if (!background) return;
    tls?.ensure(); // HTTPS slås av/på og sertifikat hentes straks innstillingene endres
    job?.stop();
    updJob?.stop();
    const u = eff('update'), hm = /^(\d{2}):(\d{2})$/.exec(u.time || '');
    if (u.auto && hm) updJob = cron.schedule(`${Number(hm[2])} ${Number(hm[1])} * * *`, autoUpdate);
    const s = eff('smb');
    if (s.on && cron.validate(s.cron)) job = cron.schedule(s.cron, () => { sync.flushAll(); runBackup(db, eff('smb')).then(r => { lastBackup = r; app.log.info({ backup: r }) }) });
  }
  if (background) {
    reschedule();
    stopDuck = startDuck(() => eff('duck'), r => { duckLog.unshift({ t: Date.now(), ok: r.ok, txt: r.msg, ip: r.ip || '' }); duckLog.length = Math.min(duckLog.length, 12) });
    app.addHook('onReady', async () => {
      tls = await startTls(app, {
        getDuck: () => eff('duck'), dataDir: cfg.dataDir, port: cfg.httpsPort,
        email: cfg.adminEmail || eff('smtp').user || (db.prepare("SELECT email FROM users WHERE role = 'admin' ORDER BY created LIMIT 1").get() || {}).email,
        log: x => { app.log.info({ tls: x.txt }); duckLog.unshift({ t: Date.now(), ok: x.ok, txt: x.txt, ip: '' }); duckLog.length = Math.min(duckLog.length, 12) }
      });
    });
  }
  // Skjold Cloud ved oppstart: start tunnelen, koble til automatisk med nøkkelen og meld fra om versjon og adresser.
  // Venter ikke på Skjold Cloud, så serveren starter selv om den ikke svarer.
  if (background || cloudOpts.start) app.addHook('onReady', async () => {
    const wasConnected = cloud.connected();
    cloud.start().catch(() => {});
    if (wasConnected) cloud.report().catch(() => {});
    skjoldAuth.startTimer();
  });
  app.addHook('onClose', async () => { skjoldAuth.stop(); cloud.stop(); job?.stop(); updJob?.stop(); clearTimeout(updWait); updater.stop(); stopDuck?.(); tls?.stop(); sync.flushAll(); cache.clear(); db.close() });
  app.decorate('sync', sync);
  app.decorate('cloud', cloud);
  app.decorate('skjoldAuth', skjoldAuth);
  return app;
}
