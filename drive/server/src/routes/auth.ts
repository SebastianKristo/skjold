import { randomBytes, randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import {
  createAppPassword, createSession, deleteSession, sha256, hashPassword, sjekkAndreFaktor, Innloggingssperre, meUser, sperretMelding, ukjentBrukerHash, passwordProblem, publicUser, suggestUsername,
  validEmail, validUsername, verifyPassword, type UserRow,
} from '../auth.js';
import { HttpError, baseUrl, clearCookie, parseCookies, requireAdmin, requireUser, sessionCookie, str } from '../http.js';
import { glemtRoutes } from '../glemt.js';
import { frontchannelSvar, lagNokkelHenter, LogoutFeil, sjekkLogoutToken, trygtMal } from '../cloudStatus.js';
import { bindingStemmer, discover, exchangeCode, kanPasskey, oidcConfig, OidcError, oidcScope, startLogin, takeState, type OidcIdentity } from '../oidc.js';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Informasjonskapselen som binder «Logg inn med Skjold» til nettleseren som startet den. */
const FLYT = 'skjold_flyt';
/** Bare en sti på denne serveren. «//vert» og «/\\vert» er adresser til andre sider (nettleserne leser \\ som /). */
export const safeReturn = (v: unknown, fallback = '/') =>
  typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !/[\\\u0000-\u001f]/.test(v) ? v : fallback;

export function authRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { db } = ctx;
  const sperre = new Innloggingssperre({ hva: 'Drive', logg: (m) => ctx.log.warn(m) });
  const secure = (req: FastifyRequest) =>
    (ctx.config.publicUrl ?? '').startsWith('https:') || String(req.headers['x-forwarded-proto'] ?? req.protocol) === 'https';
  const userById = (id: string) => db.get<UserRow>('SELECT * FROM users WHERE id = ?', id)!;
  const count = () => db.get<{ n: number }>('SELECT count(*) AS n FROM users')!.n;
  /** Det «Påloggede enheter» viser om en ny økt: nettleseren og IP-en (maskeres i createSession). */
  const klient = (req: FastifyRequest) => ({ userAgent: str(req.headers['user-agent']) ?? null, ip: req.ip });
  // «Glemt passordet?» (Skjold Post): nytt passord via e-post fra Skjold Cloud. Nullstiller sperren under.
  glemtRoutes(f, app, sperre);

  // ---------- åpent ----------
  f.get('/api/health', async () => ({ ok: true, version: app.version }));

  f.get('/api/system/info', async () => ({
    name: 'Skjold Drive',
    version: app.version,
    setup: count() > 0,
    // passkey: serveren er koblet til Skjold Cloud, så «Logg inn med passkey» bruker den universelle Skjold-passkeyen
    skjold: await oidcConfig(ctx).then((c) => ({ login: Boolean(c), passkey: Boolean(c?.cloud) })),
    // Egne passkeyer for Drive (lokale brukere): «Logg inn med passkey» uten Skjold, se routes/okter.ts
    passkey: true,
    webdav: '/dav',
    chunk_size: ctx.config.chunkSize,
  }));

  // ---------- førstegangsoppsett ----------
  f.get('/api/setup', async () => ({ needsAdmin: count() === 0 }));

  f.post('/api/setup', async (req, reply) => {
    const b = (req.body ?? {}) as { username?: string; email?: string; password?: string; name?: string };
    const username = String(b.username ?? '').trim().toLowerCase();
    if (!validUsername(username)) throw new HttpError(400, 'Brukernavnet kan ha små bokstaver, tall, punktum, bindestrek og understrek');
    if (b.email && !validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    const pp = passwordProblem(b.password);
    if (pp) throw new HttpError(400, pp);
    const hash = await hashPassword(b.password!);
    const id = randomUUID();
    // Bare den første brukeren kan lages her. Sjekken og innsettingen skjer i samme setning.
    const r = db.run(
      `INSERT INTO users (id, username, email, name, role, password_hash, created_at)
       SELECT ?, ?, ?, ?, 'admin', ?, ? WHERE NOT EXISTS (SELECT 1 FROM users)`,
      id, username, b.email?.trim() || null, (b.name ?? '').trim(), hash, Date.now(),
    );
    if (!r.changes) throw new HttpError(409, 'Serveren er allerede satt opp');
    await ctx.store.ensureRoot(id);
    const token = createSession(db, id, { device: 'oppsett', method: 'oppsett', ...klient(req) });
    reply.header('set-cookie', sessionCookie(token, secure(req)));
    return { token, user: meUser(db, userById(id)) };
  });

  // ---------- brukernavn/e-post og passord ----------
  f.post('/api/auth/login', async (req, reply) => {
    const b = (req.body ?? {}) as { username?: string; email?: string; password?: string; device_name?: string; code?: string };
    const login = String(b.username ?? b.email ?? '').trim();
    const vent = sperre.vent(req.ip, login);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    const u = login ? db.get<UserRow>('SELECT * FROM users WHERE username = ? OR lower(email) = lower(?)', login.toLowerCase(), login) : undefined;
    // Sjekk mot en hash også når brukeren ikke finnes, så svartiden ikke røper hvilke brukernavn som finnes.
    const ok = await verifyPassword(u?.password_hash ?? (await ukjentBrukerHash()), String(b.password ?? ''));
    if (!u || !u.password_hash || !ok) {
      sperre.feilet(req.ip, login);
      throw new HttpError(401, 'Feil brukernavn eller passord');
    }
    if (u.disabled) throw new HttpError(403, 'Brukeren er sperret');
    // Tofaktor: riktig passord, men koden mangler. Klienten spør etter den og sender alt på nytt med `code`.
    if (u.totp_secret) {
      const code = String(b.code ?? '').trim();
      if (!code) throw new HttpError(401, 'Skriv inn koden fra autentiseringsappen', { two_factor: true });
      if (!sjekkAndreFaktor(db, u.id, code)) {
        sperre.feilet(req.ip, login);
        throw new HttpError(401, 'Feil kode. Bruk koden som står i appen nå, eller en reservekode.', { two_factor: true });
      }
    }
    sperre.lyktes(req.ip, login);
    const token = createSession(db, u.id, { device: str(b.device_name) ?? 'web', method: 'passord', ...klient(req) });
    reply.header('set-cookie', sessionCookie(token, secure(req)));
    return { token, user: meUser(db, u) };
  });

  f.post('/api/auth/logout', async (req, reply) => {
    if (req.token) {
      await app.godkjenn.glem(sha256(req.token));
      deleteSession(db, req.token);
    }
    reply.header('set-cookie', clearCookie(secure(req)));
    return { ok: true };
  });

  // Med disken filene ligger på, så sidemenyen kan vise «X av Y» også uten lagringsgrense.
  f.get('/api/me', async (req) => {
    const me = meUser(db, requireUser(req));
    const disk = await statfs(ctx.config.filesDir).catch(() => null);
    return { ...me, disk_total_bytes: disk ? disk.blocks * disk.bsize : null, disk_free_bytes: disk ? disk.bavail * disk.bsize : null };
  });

  f.patch('/api/me', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string; email?: string; password?: string; current_password?: string; avatar_url?: string | null };
    if (typeof b.name === 'string') db.run('UPDATE users SET name = ? WHERE id = ?', b.name.trim().slice(0, 100), u.id);
    if (typeof b.email === 'string') {
      if (!validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
      if (db.get('SELECT 1 FROM users WHERE lower(email) = lower(?) AND id <> ?', b.email, u.id)) throw new HttpError(409, 'E-postadressen er i bruk');
      db.run('UPDATE users SET email = ? WHERE id = ?', b.email.trim(), u.id);
    }
    // Eget profilbilde: da overskriver ikke Skjold det. null går tilbake til bildet fra Skjold.
    if (b.avatar_url === null) db.run('UPDATE users SET avatar_url = NULL, avatar_custom = 0 WHERE id = ?', u.id);
    else if (typeof b.avatar_url === 'string') {
      if (!/^https?:\/\//i.test(b.avatar_url) || b.avatar_url.length > 1000) throw new HttpError(400, 'Profilbildet må være en http- eller https-adresse');
      db.run('UPDATE users SET avatar_url = ?, avatar_custom = 1 WHERE id = ?', b.avatar_url, u.id);
    }
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
      if (u.password_hash && !(await verifyPassword(u.password_hash, String(b.current_password ?? '')))) throw new HttpError(403, 'Feil nåværende passord');
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(b.password), u.id);
    }
    return meUser(db, { ...userById(u.id), session_skjold: u.session_skjold, session_device: u.session_device });
  });

  // ---------- app-passord (WebDAV) ----------
  f.get('/api/me/app-passwords', async (req) => {
    const u = requireUser(req);
    return { app_passwords: db.all('SELECT id, name, created_at, last_used_at FROM app_passwords WHERE user_id = ? ORDER BY created_at DESC', u.id) };
  });
  f.post('/api/me/app-passwords', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string };
    const name = String(b.name ?? '').trim().slice(0, 80) || 'WebDAV';
    if (db.get<{ n: number }>('SELECT count(*) AS n FROM app_passwords WHERE user_id = ?', u.id)!.n >= 50) throw new HttpError(400, 'Du har for mange app-passord. Slett noen først.');
    // Passordet vises bare nå. Bare sha256 av det lagres.
    return { ...createAppPassword(db, u.id, name), username: u.username };
  });
  const delAppPassword = async (req: FastifyRequest) => {
    const u = requireUser(req);
    const id = str((req.params as { id?: string }).id) ?? str((req.query as { id?: string }).id) ?? str((req.body as { id?: string } | undefined)?.id);
    if (!id) throw new HttpError(400, 'id mangler');
    const r = db.run('DELETE FROM app_passwords WHERE id = ? AND user_id = ?', id, u.id);
    if (!r.changes) throw new HttpError(404, 'Finnes ikke');
    return { ok: true };
  };
  f.delete('/api/me/app-passwords/:id', delAppPassword);
  f.delete('/api/me/app-passwords', delAppPassword);

  // ---------- Logg inn med Skjold ----------
  /** Navn og profilbilde fra Skjold. Bildet bare hvis brukeren ikke har satt et eget. */
  const syncProfile = (userId: string, id: OidcIdentity) =>
    db.run(
      `UPDATE users SET name = COALESCE(NULLIF(?, ''), name),
              avatar_url = CASE WHEN avatar_custom = 1 THEN avatar_url ELSE COALESCE(?, avatar_url) END,
              email = COALESCE(email, ?)
        WHERE id = ?`,
      id.name ?? '', id.picture ?? null, id.email ?? null, userId,
    );

  /** Finn brukeren til en Skjold-identitet: etter sub, så etter e-post. Lag ny bare hvis det er lov. */
  async function userFor(id: OidcIdentity): Promise<UserRow> {
    let u = db.get<UserRow>('SELECT * FROM users WHERE skjold_sub = ?', id.sub);
    if (!u && id.email && id.email_verified !== false) {
      u = db.get<UserRow>('SELECT * FROM users WHERE lower(email) = lower(?) AND skjold_sub IS NULL', id.email);
      if (u) db.run('UPDATE users SET skjold_sub = ? WHERE id = ?', id.sub, u.id);
    }
    // Ny eller sperret Skjold-bruker: spør Skjold Cloud med en gang (ellers må personen vente på neste synk etter at
    // eieren har delt serveren). Synken lager brukeren, eller åpner den igjen, hvis personen er medlem.
    if (!u || (u.disabled && u.skjold_sub === id.sub)) {
      await app.cloud.syncMembers().catch(() => undefined);
      u = db.get<UserRow>('SELECT * FROM users WHERE skjold_sub = ?', id.sub) ?? u;
    }
    if (!u) {
      const n = count();
      if (!ctx.config.oidc.autoRegister && n > 0) {
        throw new HttpError(403, 'Du har ikke tilgang til denne serveren ennå. Be eieren dele den med deg i Skjold Cloud.');
      }
      const uid = randomUUID();
      db.run(
        'INSERT INTO users (id, username, email, name, avatar_url, role, skjold_sub, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        uid, suggestUsername(db, id.email, id.name), id.email ?? null, id.name ?? '', id.picture ?? null, n === 0 && !id.barn ? 'admin' : 'user', id.sub, Date.now(),
      );
      u = userById(uid);
    } else {
      syncProfile(u.id, id);
    }
    // Barneprofiler i Skjold-familien blir aldri administrator.
    if (id.barn && u.role === 'admin') db.run(`UPDATE users SET role = 'user' WHERE id = ?`, u.id);
    if (u.disabled) throw new HttpError(403, 'Brukeren er sperret');
    await ctx.store.ensureRoot(u.id);
    return userById(u.id);
  }

  /** «Koble til Skjold-konto»: lagre skjold_sub på en innlogget (lokal) bruker. */
  function linkUser(userId: string, id: OidcIdentity): UserRow {
    if (db.get('SELECT 1 FROM users WHERE skjold_sub = ? AND id <> ?', id.sub, userId)) throw new HttpError(409, 'Denne Skjold-kontoen er allerede koblet til en annen bruker her.');
    const u = db.get<UserRow>('SELECT * FROM users WHERE id = ?', userId);
    if (!u || u.disabled) throw new HttpError(403, 'Brukeren finnes ikke eller er sperret');
    if (u.skjold_sub && u.skjold_sub !== id.sub) throw new HttpError(409, 'Brukeren er allerede koblet til en annen Skjold-konto.');
    db.run('UPDATE users SET skjold_sub = ? WHERE id = ?', id.sub, userId);
    syncProfile(userId, id);
    return userById(userId);
  }

  f.get('/api/auth/skjold/config', async () => {
    const cfg = await oidcConfig(ctx);
    if (!cfg) return { enabled: false };
    const d = await discover(ctx, cfg.issuer).catch(() => null);
    return {
      enabled: true,
      issuer: cfg.issuer,
      client_id: cfg.clientId,
      authorization_endpoint: d?.authorization_endpoint ?? null,
      scope: oidcScope(d),
      app_redirect_uris: ctx.config.oidc.appRedirectUris,
      // Appene legger til login_hint=passkey for «Logg inn med passkey» (universell Skjold-passkey) når dette er true
      passkey: kanPasskey(cfg, d),
    };
  });

  /**
   * Start «Logg inn med Skjold» fra nettleseren. Innloggingen bindes til nettleseren med en informasjonskapsel (login-CSRF:
   * ingen kan sende deg en ferdig tilbakelenke og logge deg inn som seg selv). Bare når tilbakeadressen er på samme
   * adresse som nettleseren står på, kan kapselen følge med tilbake; ellers startes den uten binding som før.
   */
  const startWeb = async (req: FastifyRequest, reply: FastifyReply, returnTo: string | undefined, linkUserId?: string, passkey = false, stille = false) => {
    const redirectUri = await app.cloud.webRedirect(baseUrl(req, ctx.config.publicUrl));
    let bind: string | undefined;
    try {
      if (new URL(redirectUri).origin === new URL(baseUrl(req)).origin) bind = randomBytes(18).toString('base64url');
    } catch {
      /* ugyldig adresse: uten binding */
    }
    const metode = (req.query as { metode?: string }).metode;
    const url = await startLogin(ctx, redirectUri, returnTo, linkUserId, passkey, stille, bind, metode);
    if (bind) {
      reply.header('set-cookie', `${FLYT}=${bind}; Path=/api/auth/skjold; Max-Age=900; HttpOnly; SameSite=Lax${redirectUri.startsWith('https://') ? '; Secure' : ''}`);
    }
    return url;
  };

  f.get('/api/auth/skjold/login', async (req, reply) => {
    const q = req.query as { return_to?: string; passkey?: string };
    try {
      const url = await startWeb(req, reply, safeReturn(q.return_to), undefined, q.passkey === '1');
      return reply.redirect(url, 302);
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(400, e.message);
      throw e;
    }
  });

  f.post('/api/auth/skjold/link', async (req, reply) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { return_to?: string };
    try {
      return { url: await startWeb(req, reply, safeReturn(b.return_to, '/innstillinger'), u.id) };
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(400, e.message);
      throw e;
    }
  });

  f.get('/api/auth/skjold/callback', async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string; error_description?: string };
    const fail = (msg: string, status = 400) =>
      reply
        .code(status)
        .type('text/html; charset=utf-8')
        .send(`<!doctype html><meta charset="utf-8"><title>Skjold Drive</title><body style="background:#0b0b0c;color:#f2f2ee;font-family:Sora,sans-serif;padding:40px"><h1>Innloggingen virket ikke</h1><p>${escapeHtml(msg)}</p><p><a style="color:#f0c46a" href="/">Tilbake</a></p></body>`);
    if (q.error) {
      // Stille innlogging (prompt=none) uten Skjold-økt: vanlig innlogging med Skjold i stedet.
      const st = q.state && /^(login|interaction|consent)_required$/.test(q.error) ? takeState(ctx, q.state) : undefined;
      if (st && !st.link_user_id) return reply.redirect(`/api/auth/skjold/login?return_to=${encodeURIComponent(st.return_to ?? '/')}`, 302);
      return fail(q.error_description || q.error);
    }
    if (!q.code || !q.state) return fail('Svaret fra Skjold mangler kode eller state');
    const st = takeState(ctx, q.state);
    if (!st) return fail('Innloggingen er utløpt eller allerede brukt. Prøv igjen.');
    if (!bindingStemmer(st.bind, parseCookies(req.headers.cookie)[FLYT])) return fail('Innloggingen ble startet i en annen nettleser. Start innloggingen på nytt.');
    try {
      const id = await exchangeCode(ctx, q.code, st.code_verifier, st.redirect_uri, st.nonce);
      const u = st.link_user_id ? linkUser(st.link_user_id, id) : await userFor(id);
      const token = createSession(db, u.id, { device: 'web (Skjold)', skjold: true, method: 'skjold', skjoldSid: id.sid, ...klient(req) });
      await app.godkjenn.husk(sha256(token), id.tokens);
      reply.header('set-cookie', sessionCookie(token, secure(req)));
      return reply.redirect(st.return_to ?? '/', 302);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message, e.status);
      if (e instanceof OidcError) return fail(e.message);
      throw e;
    }
  });

  // ---------- Felles utlogging og innlogging fra Skjold Cloud ----------
  /**
   * Tredjeparts-startet innlogging (OIDC Core 4): «Mine tjenester» i Skjold Cloud sender hit med iss og
   * target_link_uri. Vi prøver stille (prompt=none) og faller tilbake til vanlig innlogging.
   */
  f.get('/api/auth/skjold/start', async (req, reply) => {
    const q = req.query as { iss?: string; target_link_uri?: string };
    const cfg = await oidcConfig(ctx);
    if (!cfg) throw new HttpError(400, 'Innlogging med Skjold er ikke satt opp');
    if (q.iss && q.iss.replace(/\/+$/, '') !== cfg.issuer) throw new HttpError(400, 'Ukjent utsteder');
    const mal = trygtMal(q.target_link_uri);
    try {
      return reply.redirect(await startWeb(req, reply, safeReturn(mal), undefined, false, true), 302);
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(400, e.message);
      throw e;
    }
  });

  /** Sletter øktene fra «Logg inn med Skjold» med samme sid, eller alle for sub. Gir antallet. */
  const loggUtSkjold = (o: { sub?: string; sid?: string }) => {
    if (o.sid) return db.run('DELETE FROM sessions WHERE skjold_sid = ?', o.sid).changes;
    return db.run(`DELETE FROM sessions WHERE skjold = 1 AND user_id IN (SELECT id FROM users WHERE skjold_sub = ?)`, o.sub!).changes;
  };
  const nokler = new Map<string, ReturnType<typeof lagNokkelHenter>>();

  // Back-channel logout: Skjold Cloud POSTer logout_token (application/x-www-form-urlencoded).
  f.register(async (s) => {
    s.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(String(body)))));
    s.post('/api/auth/skjold/backchannel-logout', async (req, reply) => {
      reply.header('cache-control', 'no-store');
      const cfg = await oidcConfig(ctx);
      if (!cfg) return reply.code(400).send({ error: 'invalid_request' });
      const token = String((req.body as { logout_token?: string } | undefined)?.logout_token ?? '');
      if (!nokler.has(cfg.issuer)) nokler.set(cfg.issuer, lagNokkelHenter((...a) => ctx.fetch(...a), cfg.issuer));
      try {
        const hvem = await sjekkLogoutToken(token, { issuer: cfg.issuer, clientId: cfg.clientId, nokler: nokler.get(cfg.issuer)! });
        const n = loggUtSkjold(hvem);
        if (n) ctx.log.info(`Skjold Cloud: logget ut ${n} ${n === 1 ? 'økt' : 'økter'}`);
        return { ok: true };
      } catch (e) {
        if (e instanceof LogoutFeil) return reply.code(400).send({ error: 'invalid_request', error_description: e.message });
        throw e;
      }
    });
  });

  /** Front-channel logout: vises i en usynlig ramme hos Skjold Cloud. */
  f.get('/api/auth/skjold/frontchannel-logout', async (req, reply) => {
    const q = req.query as { iss?: string; sid?: string };
    const cfg = await oidcConfig(ctx);
    if (cfg && q.sid && (!q.iss || q.iss.replace(/\/+$/, '') === cfg.issuer)) loggUtSkjold({ sid: String(q.sid).slice(0, 200) });
    if (req.token) deleteSession(db, req.token);
    const svar = frontchannelSvar(cfg?.issuer ?? ctx.config.cloudUrl);
    for (const [k, v] of Object.entries(svar.headers)) reply.header(k, v);
    reply.header('set-cookie', clearCookie(secure(req)));
    return reply.type('text/html; charset=utf-8').send(svar.html);
  });

  /** Appene gjør innloggingen selv (med PKCE) og sender koden hit. */
  f.post('/api/auth/skjold/app', async (req) => {
    const b = (req.body ?? {}) as { code?: string; code_verifier?: string; redirect_uri?: string; device_name?: string };
    if (!b.code || !b.code_verifier || !b.redirect_uri) throw new HttpError(400, 'code, code_verifier og redirect_uri trengs');
    try {
      const id = await exchangeCode(ctx, b.code, b.code_verifier, b.redirect_uri, null);
      const u = await userFor(id);
      const token = createSession(db, u.id, { device: str(b.device_name) ?? 'app (Skjold)', skjold: true, method: 'skjold', skjoldSid: id.sid, ...klient(req) });
      await app.godkjenn.husk(sha256(token), id.tokens);
      return { token, user: meUser(db, { ...u, session_skjold: 1 }) };
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(401, e.message);
      throw e;
    }
  });

  f.post('/api/auth/skjold/app/link', async (req) => {
    const me = requireUser(req);
    const b = (req.body ?? {}) as { code?: string; code_verifier?: string; redirect_uri?: string; device_name?: string };
    if (!b.code || !b.code_verifier || !b.redirect_uri) throw new HttpError(400, 'code, code_verifier og redirect_uri trengs');
    try {
      const id = await exchangeCode(ctx, b.code, b.code_verifier, b.redirect_uri, null);
      const u = linkUser(me.id, id);
      const token = createSession(db, u.id, { device: str(b.device_name) ?? 'app (Skjold)', skjold: true, method: 'skjold', skjoldSid: id.sid, ...klient(req) });
      await app.godkjenn.husk(sha256(token), id.tokens);
      return { token, user: meUser(db, { ...u, session_skjold: 1 }) };
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(401, e.message);
      throw e;
    }
  });

  // ---------- andre brukere (for deling) ----------
  f.get('/api/users/search', async (req) => {
    const u = requireUser(req);
    const q = String((req.query as { q?: string }).q ?? '').trim().toLowerCase();
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const rows = db.all<UserRow>(
      `SELECT * FROM users WHERE id <> ? AND disabled = 0 AND (? = '' OR username LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\' OR lower(email) LIKE ? ESCAPE '\\')
        ORDER BY name, username LIMIT 20`,
      u.id, q, like, like, like,
    );
    return { users: rows.map((r) => publicUser(r)) };
  });

  // ---------- administrasjon ----------
  const usage = (id: string) => db.get<{ n: number; c: number }>(`SELECT COALESCE(sum(size), 0) AS n, count(*) AS c FROM files WHERE owner_id = ? AND type = 'file'`, id)!;
  const adminUser = (u: UserRow) => {
    const x = usage(u.id);
    return { ...publicUser(u), disabled: Boolean(u.disabled), has_password: Boolean(u.password_hash), two_factor: Boolean(u.totp_secret), quota_bytes: u.quota_bytes, used_bytes: x.n, file_count: x.c, created_at: u.created_at };
  };

  f.get('/api/admin/users', async (req) => {
    requireAdmin(req);
    return { users: db.all<UserRow>('SELECT * FROM users ORDER BY created_at').map(adminUser) };
  });

  f.post('/api/admin/users', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { username?: string; email?: string; name?: string; password?: string; role?: string; quota_bytes?: number | null };
    const username = String(b.username ?? '').trim().toLowerCase();
    if (!validUsername(username)) throw new HttpError(400, 'Ugyldig brukernavn');
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) throw new HttpError(409, 'Brukernavnet er tatt');
    if (b.email && !validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (b.email && db.get('SELECT 1 FROM users WHERE lower(email) = lower(?)', b.email)) throw new HttpError(409, 'E-postadressen er i bruk');
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
    }
    const id = randomUUID();
    db.run(
      'INSERT INTO users (id, username, email, name, role, password_hash, quota_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, username, b.email?.trim() || null, (b.name ?? '').trim(), b.role === 'admin' ? 'admin' : 'user',
      b.password ? await hashPassword(b.password) : null, typeof b.quota_bytes === 'number' ? b.quota_bytes : null, Date.now(),
    );
    await ctx.store.ensureRoot(id);
    return adminUser(userById(id));
  });

  const patchUser = async (me: UserRow, id: string | undefined, b: Record<string, any>) => {
    const u = id ? db.get<UserRow>('SELECT * FROM users WHERE id = ?', id) : undefined;
    if (!u) throw new HttpError(404, 'Brukeren finnes ikke');
    if (u.id === me.id && (b.role === 'user' || b.disabled === true)) throw new HttpError(400, 'Du kan ikke ta fra deg selv administratortilgangen');
    if (typeof b.name === 'string') db.run('UPDATE users SET name = ? WHERE id = ?', b.name.trim(), u.id);
    if (typeof b.email === 'string') {
      if (!validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
      if (db.get('SELECT 1 FROM users WHERE lower(email) = lower(?) AND id <> ?', b.email.trim(), u.id)) throw new HttpError(409, 'E-postadressen er i bruk');
      db.run('UPDATE users SET email = ? WHERE id = ?', b.email.trim(), u.id);
    }
    if (b.role === 'admin' || b.role === 'user') db.run('UPDATE users SET role = ? WHERE id = ?', b.role, u.id);
    if (typeof b.disabled === 'boolean') {
      db.run('UPDATE users SET disabled = ? WHERE id = ?', b.disabled, u.id);
      if (b.disabled) db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    }
    if (b.quota_bytes === null || typeof b.quota_bytes === 'number') db.run('UPDATE users SET quota_bytes = ? WHERE id = ?', b.quota_bytes, u.id);
    // Brukeren har mistet telefonen og reservekodene: administratoren slår av tofaktor.
    if (b.two_factor === false && u.totp_secret) {
      db.run('UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last = 0, totp_recovery = NULL WHERE id = ?', u.id);
      ctx.log.warn(`Tofaktor: ${me.username} slo av tofaktor for ${u.username}`);
    }
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(b.password), u.id);
    }
    return adminUser(userById(u.id));
  };
  f.patch('/api/admin/users/:id', async (req) => patchUser(requireAdmin(req), (req.params as { id: string }).id, (req.body ?? {}) as any));
  f.patch('/api/admin/users', async (req) => {
    const b = (req.body ?? {}) as { id?: string };
    return patchUser(requireAdmin(req), b.id, b);
  });

  f.get('/api/admin/stats', async (req) => {
    requireAdmin(req);
    const files = db.get<{ c: number; n: number }>(`SELECT count(*) AS c, COALESCE(sum(size), 0) AS n FROM files WHERE type = 'file' AND trashed_at IS NULL`)!;
    const trash = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE type = 'file' AND trashed_at IS NOT NULL`)!;
    const versions = db.get<{ c: number; n: number }>('SELECT count(*) AS c, COALESCE(sum(size), 0) AS n FROM versions')!;
    const disk = await statfs(ctx.config.filesDir).catch(() => null);
    return {
      users: count(),
      files: files.c,
      folders: db.get<{ c: number }>(`SELECT count(*) AS c FROM files WHERE type = 'folder' AND trashed_at IS NULL`)!.c,
      bytes: files.n,
      trash_bytes: trash.n,
      versions: versions.c,
      versions_bytes: versions.n,
      shares: db.get<{ c: number }>('SELECT count(*) AS c FROM shares')!.c,
      disk: disk ? { total_bytes: disk.blocks * disk.bsize, free_bytes: disk.bavail * disk.bsize } : null,
      version: app.version,
    };
  });

  /** Skann alt på nytt (etter store endringer utenfra). */
  f.post('/api/admin/scan', async (req) => {
    requireAdmin(req);
    return app.scanner.scanAll();
  });

  // ---------- Skjold Cloud ----------
  f.get('/api/admin/cloud', async (req) => {
    requireAdmin(req);
    return app.cloud.status();
  });
  f.post('/api/admin/cloud/pair', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { name?: string };
    try {
      return await app.cloud.start(b.name?.trim() || 'Skjold Drive');
    } catch (e) {
      throw new HttpError(502, `Kunne ikke starte koblingen: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  f.get('/api/admin/cloud/pair', async (req) => {
    requireAdmin(req);
    return app.cloud.status();
  });
  f.put('/api/admin/cloud/key', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { key?: string };
    try {
      return await app.cloud.setKey(String(b.key ?? ''));
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
  });
  f.delete('/api/admin/cloud', async (req) => {
    requireAdmin(req);
    return app.cloud.disconnect();
  });
  f.post('/api/admin/cloud/sync', async (req) => {
    requireAdmin(req);
    try {
      return await app.cloud.syncMembers();
    } catch (e) {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    }
  });
}
