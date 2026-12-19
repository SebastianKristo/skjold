import { statfs } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import {
  createSession, deleteSession, hashPassword, sha256, Innloggingssperre, passwordProblem, safeReturn, sperretMelding, ukjentBrukerHash, publicUser, validEmail, verifyPassword, type UserRow,
} from '../auth.js';
import { glemtRoutes } from '../glemt.js';
import { sjekkAndreFaktor } from '../tofaktor.js';
import { frontchannelSvar, lagNokkelHenter, LogoutFeil, sjekkLogoutToken, trygtMal } from '../cloudStatus.js';
import { parseQuota, storageOf, usedBytes } from '../kvote.js';
import { immichOf, linkAndImport } from '../immich-links.js';
import { HttpError, baseUrl, clearCookie, needUuid, requireAdmin, requireUser, sessionCookie } from '../http.js';
import { discover, exchangeCode, kanPasskey, oidcConfig, OidcError, oidcScope, startLogin, takeState, type OidcIdentity } from '../oidc.js';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function authRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'Bilder', logg: (m) => ctx.log.warn(m) });
  // «Glemt passordet?» (Skjold Post): nytt passord via e-post fra Skjold Cloud. Nullstiller sperren.
  glemtRoutes(f, app, sperre);
  const secure = (req: { protocol: string; headers: Record<string, unknown> }) =>
    (ctx.config.publicUrl ?? '').startsWith('https:') || String(req.headers['x-forwarded-proto'] ?? req.protocol) === 'https';

  // ---------- førstegangsoppsett ----------
  f.get('/api/setup', async () => {
    const r = await one<{ n: number }>(sql, 'SELECT count(*)::int AS n FROM users');
    return { needsAdmin: r!.n === 0 };
  });

  f.post('/api/setup', async (req, reply) => {
    const b = (req.body ?? {}) as { email?: string; name?: string; password?: string };
    if (!validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    const pp = passwordProblem(b.password);
    if (pp) throw new HttpError(400, pp);
    const hash = await hashPassword(b.password!);
    // Bare den første brukeren kan lages her. Sjekken og innsettingen skjer i samme setning.
    const u = await one<UserRow>(
      sql,
      `INSERT INTO users (email, name, role, password_hash) SELECT $1, $2, 'admin', $3 WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING *`,
      [b.email!.trim(), (b.name ?? '').trim(), hash],
    );
    if (!u) throw new HttpError(409, 'Serveren er allerede satt opp');
    const token = await createSession(sql, u.id, 'oppsett');
    reply.header('set-cookie', sessionCookie(token, secure(req)));
    return { token, user: publicUser(u, false) };
  });

  // ---------- e-post og passord ----------
  f.post('/api/auth/login', async (req, reply) => {
    const b = (req.body ?? {}) as { email?: string; password?: string; device?: string; code?: string };
    const login = typeof b.email === 'string' ? b.email.trim() : '';
    const vent = sperre.vent(req.ip, login);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    const u = login ? await one<UserRow>(sql, 'SELECT * FROM users WHERE lower(email) = lower($1)', [login]) : undefined;
    // Sjekk mot en hash også når brukeren ikke finnes, så svartiden ikke røper hvilke e-poster som finnes.
    const ok = await verifyPassword(u?.password_hash ?? (await ukjentBrukerHash()), String(b.password ?? ''));
    if (!u || !u.password_hash || !ok) {
      sperre.feilet(req.ip, login);
      throw new HttpError(401, 'Feil e-post eller passord');
    }
    if (u.is_disabled) throw new HttpError(403, 'Brukeren er sperret');
    // Tofaktor (tofaktor.ts): riktig passord, men koden mangler eller er feil. Feil kode teller i sperren.
    if (u.totp_secret) {
      if (typeof b.code !== 'string' || !b.code.trim()) {
        throw new HttpError(401, 'Skriv koden fra autentiseringsappen', { two_factor: true });
      }
      if (!(await sjekkAndreFaktor(sql, app.totp, u, b.code))) {
        sperre.feilet(req.ip, login);
        throw new HttpError(401, 'Feil kode', { two_factor: true });
      }
    }
    sperre.lyktes(req.ip, login);
    const token = await createSession(sql, u.id, b.device);
    reply.header('set-cookie', sessionCookie(token, secure(req)));
    return { token, user: publicUser(u, false) };
  });

  f.post('/api/auth/logout', async (req, reply) => {
    if (req.token) {
      await app.godkjenn.glem(sha256(req.token));
      await deleteSession(sql, req.token);
    }
    reply.header('set-cookie', clearCookie(secure(req)));
    return { ok: true };
  });

  /** Brukeren, med forbruk og lagringsgrense (`used_bytes`, `quota_bytes`; null = ingen grense). */
  f.get('/api/me', async (req) => {
    const u = requireUser(req);
    return { ...publicUser(u), used_bytes: await usedBytes(sql, u.id) };
  });

  /** Forbruk og lagringsgrense for brukeren. */
  // Med disken bilder lagres på (disk_total_bytes / disk_free_bytes), så sidemenyen kan vise «X av Y brukt».
  f.get('/api/me/storage', async (req) => {
    const st = await storageOf(sql, requireUser(req).id);
    const disk = await statfs(ctx.config.uploadDir).then((d) => ({ disk_total_bytes: d.blocks * d.bsize, disk_free_bytes: d.bavail * d.bsize })).catch(() => ({}));
    return { ...st, ...disk };
  });

  f.patch('/api/me', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string; password?: string; current_password?: string; avatar_url?: string | null };
    if (typeof b.name === 'string') await sql.query('UPDATE users SET name = $2 WHERE id = $1', [u.id, b.name.trim().slice(0, 100)]);
    // Eget profilbilde: da overskriver ikke Skjold det. null går tilbake til bildet fra Skjold (ved neste innlogging eller synk).
    if (b.avatar_url === null) await sql.query('UPDATE users SET avatar_url = NULL, avatar_custom = false WHERE id = $1', [u.id]);
    else if (typeof b.avatar_url === 'string') {
      if (!/^https?:\/\//i.test(b.avatar_url) || b.avatar_url.length > 1000) throw new HttpError(400, 'Profilbildet må være en http- eller https-adresse');
      await sql.query('UPDATE users SET avatar_url = $2, avatar_custom = true WHERE id = $1', [u.id, b.avatar_url]);
    }
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
      if (u.password_hash && !(await verifyPassword(u.password_hash, String(b.current_password ?? '')))) throw new HttpError(403, 'Feil nåværende passord');
      await sql.query('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, await hashPassword(b.password)]);
    }
    return publicUser((await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [u.id]))!, Boolean(u.session_skjold));
  });

  // ---------- Logg inn med Skjold ----------
  /** Navn og profilbilde fra Skjold. Bildet bare hvis brukeren ikke har satt et eget. */
  const syncProfile = (userId: string, id: OidcIdentity) =>
    sql.query(
      `UPDATE users SET name = COALESCE(NULLIF($2, ''), name),
              avatar_url = CASE WHEN avatar_custom THEN avatar_url ELSE COALESCE($3, avatar_url) END
        WHERE id = $1`,
      [userId, id.name ?? '', id.picture ?? null],
    );

  /** Finn brukeren til en Skjold-identitet: etter sub, så etter e-post. Lag ny bare hvis det er slått på. */
  async function userFor(id: OidcIdentity): Promise<UserRow> {
    let u = await one<UserRow>(sql, 'SELECT * FROM users WHERE skjold_sub = $1', [id.sub]);
    if (!u && id.email && id.email_verified !== false) {
      u = await one<UserRow>(sql, 'SELECT * FROM users WHERE lower(email) = lower($1) AND skjold_sub IS NULL', [id.email]);
      if (u) await sql.query('UPDATE users SET skjold_sub = $2 WHERE id = $1', [u.id, id.sub]);
    }
    // Ny eller sperret Skjold-bruker: spør Skjold Cloud med en gang (ellers må personen vente på neste synk etter at
    // eieren har delt serveren). Synken lager brukeren, eller åpner den igjen, hvis personen er medlem.
    if (!u || (u.is_disabled && u.skjold_sub === id.sub)) {
      await app.cloud.syncMembers().catch(() => undefined);
      u = (await one<UserRow>(sql, 'SELECT * FROM users WHERE skjold_sub = $1', [id.sub])) ?? u;
    }
    if (!u) {
      const count = (await one<{ n: number }>(sql, 'SELECT count(*)::int AS n FROM users'))!.n;
      if (!ctx.config.oidc.autoRegister && count > 0) {
        throw new HttpError(403, 'Du har ikke tilgang til denne serveren ennå. Be eieren dele den med deg i Skjold Cloud.');
      }
      u = (await one<UserRow>(sql, 'INSERT INTO users (email, name, avatar_url, role, skjold_sub) VALUES ($1, $2, $3, $4, $5) RETURNING *', [
        id.email ?? `${id.sub}@skjold`, id.name ?? '', id.picture ?? null, count === 0 && !id.barn ? 'admin' : 'user', id.sub,
      ]))!;
    } else {
      await syncProfile(u.id, id);
    }
    // Barneprofiler i Skjold-familien blir aldri administrator.
    if (id.barn && u.role === 'admin') await sql.query(`UPDATE users SET role = 'user' WHERE id = $1`, [u.id]);
    if (u.is_disabled) throw new HttpError(403, 'Brukeren er sperret');
    return (await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [u.id]))!;
  }

  /** «Koble til Skjold-konto»: lagre skjold_sub på en innlogget (lokal) bruker. */
  async function linkUser(userId: string, id: OidcIdentity): Promise<UserRow> {
    const other = await one<UserRow>(sql, 'SELECT * FROM users WHERE skjold_sub = $1 AND id <> $2', [id.sub, userId]);
    if (other) throw new HttpError(409, 'Denne Skjold-kontoen er allerede koblet til en annen bruker her.');
    const u = await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [userId]);
    if (!u || u.is_disabled) throw new HttpError(403, 'Brukeren finnes ikke eller er sperret');
    if (u.skjold_sub && u.skjold_sub !== id.sub) throw new HttpError(409, 'Brukeren er allerede koblet til en annen Skjold-konto.');
    await sql.query('UPDATE users SET skjold_sub = $2 WHERE id = $1', [userId, id.sub]);
    await syncProfile(userId, id);
    return (await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [userId]))!;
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
      app_redirect_uri: ctx.config.oidc.appRedirectUri,
      // Appen legger til login_hint=passkey for «Logg inn med passkey» (universell Skjold-passkey) når dette er true
      passkey: kanPasskey(cfg, d),
    };
  });

  f.get('/api/auth/skjold/login', async (req, reply) => {
    const q = req.query as { return_to?: string; passkey?: string; metode?: string };
    const returnTo = safeReturn(q.return_to);
    const url = await startLogin(ctx, `${baseUrl(req, ctx.config.publicUrl)}/api/auth/skjold/callback`, returnTo, undefined, q.passkey === '1', false, q.metode);
    return reply.redirect(url, 302);
  });

  /** Web: «Koble til Skjold-konto». Gir adressen siden skal gå til. Callbacken kobler kontoen. */
  f.post('/api/auth/skjold/link', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { return_to?: string };
    const returnTo = safeReturn(b.return_to, '/innstillinger');
    try {
      return { url: await startLogin(ctx, `${baseUrl(req, ctx.config.publicUrl)}/api/auth/skjold/callback`, returnTo, u.id) };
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
        .send(`<!doctype html><meta charset="utf-8"><title>Skjold Bilder</title><body style="background:#0b0b0c;color:#f2f2ee;font-family:Sora,sans-serif;padding:40px"><h1>Innloggingen virket ikke</h1><p>${escapeHtml(msg)}</p><p><a style="color:#f0c46a" href="/">Tilbake</a></p></body>`);
    if (q.error) {
      // Stille innlogging (prompt=none) uten Skjold-økt: vanlig innlogging med Skjold i stedet.
      const st = q.state && /^(login|interaction|consent)_required$/.test(q.error) ? await takeState(ctx, q.state) : undefined;
      if (st && !st.link_user_id) return reply.redirect(`/api/auth/skjold/login?return_to=${encodeURIComponent(st.return_to ?? '/')}`, 302);
      return fail(q.error_description || q.error);
    }
    if (!q.code || !q.state) return fail('Svaret fra Skjold mangler kode eller state');
    const st = await takeState(ctx, q.state);
    if (!st) return fail('Innloggingen er utløpt eller allerede brukt. Prøv igjen.');
    try {
      const id = await exchangeCode(ctx, q.code, st.code_verifier, st.redirect_uri, st.nonce);
      const u = st.link_user_id ? await linkUser(st.link_user_id, id) : await userFor(id);
      const token = await createSession(sql, u.id, 'web (Skjold)', true, id.sid);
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
    try {
      const url = await startLogin(ctx, `${baseUrl(req, ctx.config.publicUrl)}/api/auth/skjold/callback`, safeReturn(trygtMal(q.target_link_uri)), undefined, false, true);
      return reply.redirect(url, 302);
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(400, e.message);
      throw e;
    }
  });

  /** Sletter øktene fra «Logg inn med Skjold» med samme sid, eller alle for sub. Gir antallet. */
  const loggUtSkjold = async (o: { sub?: string; sid?: string }) => {
    const r = o.sid
      ? await sql.query('DELETE FROM sessions WHERE skjold_sid = $1 RETURNING token_hash', [o.sid])
      : await sql.query('DELETE FROM sessions WHERE skjold AND user_id IN (SELECT id FROM users WHERE skjold_sub = $1) RETURNING token_hash', [o.sub]);
    return r.length;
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
        const n = await loggUtSkjold(hvem);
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
    if (cfg && q.sid && (!q.iss || q.iss.replace(/\/+$/, '') === cfg.issuer)) await loggUtSkjold({ sid: String(q.sid).slice(0, 200) });
    const svar = frontchannelSvar(cfg?.issuer ?? ctx.config.cloudUrl);
    for (const [k, v] of Object.entries(svar.headers)) reply.header(k, v);
    reply.header('set-cookie', clearCookie(secure(req)));
    return reply.type('text/html; charset=utf-8').send(svar.html);
  });

  /** Appene gjør innloggingen selv (med PKCE) og sender koden hit. */
  f.post('/api/auth/skjold/app', async (req) => {
    const b = (req.body ?? {}) as { code?: string; code_verifier?: string; redirect_uri?: string; device?: string };
    if (!b.code || !b.code_verifier || !b.redirect_uri) throw new HttpError(400, 'code, code_verifier og redirect_uri trengs');
    try {
      const id = await exchangeCode(ctx, b.code, b.code_verifier, b.redirect_uri, null);
      const u = await userFor(id);
      const token = await createSession(sql, u.id, b.device ?? 'app (Skjold)', true, id.sid);
      await app.godkjenn.husk(sha256(token), id.tokens);
      return { token, user: publicUser(u, true) };
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(401, e.message);
      throw e;
    }
  });

  /** Appen: «Koble til Skjold-konto» for den innloggede brukeren. Gir en ny Skjold-økt. */
  f.post('/api/auth/skjold/app/link', async (req) => {
    const me = requireUser(req);
    const b = (req.body ?? {}) as { code?: string; code_verifier?: string; redirect_uri?: string; device?: string };
    if (!b.code || !b.code_verifier || !b.redirect_uri) throw new HttpError(400, 'code, code_verifier og redirect_uri trengs');
    try {
      const id = await exchangeCode(ctx, b.code, b.code_verifier, b.redirect_uri, null);
      const u = await linkUser(me.id, id);
      const token = await createSession(sql, u.id, b.device ?? 'app (Skjold)', true, id.sid);
      await app.godkjenn.husk(sha256(token), id.tokens);
      return { token, user: publicUser(u, true) };
    } catch (e) {
      if (e instanceof OidcError) throw new HttpError(401, e.message);
      throw e;
    }
  });

  // ---------- administrasjon av brukere ----------
  f.get('/api/admin/users', async (req) => {
    requireAdmin(req);
    const rows = await sql.query<UserRow & { asset_count: number; usage: string; used: string }>(
      `SELECT u.*, (SELECT count(*)::int FROM assets a WHERE a.owner_id = u.id) AS asset_count,
              (SELECT COALESCE(sum(file_size), 0)::text FROM assets a WHERE a.owner_id = u.id) AS usage,
              (SELECT COALESCE(sum(file_size), 0)::text FROM assets a WHERE a.owner_id = u.id AND a.source <> 'library') AS used
         FROM users u ORDER BY u.created_at`,
    );
    const links = await sql.query<{ user_id: string; immich_id: string; email: string; name: string; last_import_at: Date | null }>(
      'SELECT user_id, immich_id, email, name, last_import_at FROM immich_users WHERE user_id IS NOT NULL AND NOT skip',
    );
    return rows.map((u) => {
      const im = links.find((l) => l.user_id === u.id);
      return {
        ...publicUser(u), asset_count: u.asset_count, usage_bytes: Number(u.usage), used_bytes: Number(u.used),
        immich: im ? { immich_id: im.immich_id, email: im.email, name: im.name, last_import_at: im.last_import_at } : null,
      };
    });
  });

  /** Medlemmet i Skjold Cloud med denne sub-en (for «Ny bruker» og «Koble Skjold Cloud-konto»). */
  async function cloudMember(sub: string) {
    const m = (await app.cloud.members().catch((e) => {
      throw new HttpError(424, `Fikk ikke hentet medlemmene fra Skjold Cloud: ${e instanceof Error ? e.message : String(e)}`);
    })).find((x) => x.sub === sub);
    if (!m) throw new HttpError(400, 'Fant ikke medlemmet i Skjold Cloud');
    return m;
  }

  /** Koble Immich-brukeren og start importen av den (eller legg den i kø). */
  async function immichFor(userId: string, immichId: string | null | undefined) {
    if (immichId === undefined) return undefined;
    if (immichId === null || immichId === '') {
      await sql.query('UPDATE immich_users SET user_id = NULL WHERE user_id = $1', [userId]);
      return null;
    }
    const other = await one<{ user_id: string }>(sql, 'SELECT user_id FROM immich_users WHERE immich_id = $1 AND user_id IS NOT NULL AND user_id <> $2', [immichId, userId]);
    if (other) throw new HttpError(409, 'Immich-brukeren er allerede koblet til en annen bruker');
    try {
      await sql.query('UPDATE immich_users SET user_id = NULL WHERE user_id = $1 AND immich_id <> $2', [userId, immichId]);
      return await linkAndImport(ctx, app.immich, immichId, userId);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
  }

  const withLinks = async (u: UserRow) => {
    const im = await immichOf(ctx, u.id);
    return { ...publicUser(u), skjold_sub: u.skjold_sub, immich: im ? { immich_id: im.immich_id, email: im.email, name: im.name, last_import_at: im.last_import_at } : null };
  };

  /**
   * Ny bruker: {email, name, password?, role, skjold_sub?, immich_id?}. Med `skjold_sub` (et medlem i Skjold Cloud)
   * hentes e-post, navn og bilde derfra, og brukeren logger inn med «Logg inn med Skjold». Med `immich_id` importeres
   * bildene, albumene og personene til den Immich-brukeren inn i den nye brukeren (fremdrift: GET /api/admin/immich/import).
   */
  f.post('/api/admin/users', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { email?: string; name?: string; password?: string; role?: string; skjold_sub?: string; immich_id?: string };
    const m = b.skjold_sub ? await cloudMember(String(b.skjold_sub)) : undefined;
    if (m && (await one(sql, 'SELECT 1 FROM users WHERE skjold_sub = $1', [m.sub]))) throw new HttpError(409, 'Skjold-kontoen er allerede koblet til en bruker');
    const email = (b.email ?? m?.email ?? '').trim();
    if (!validEmail(email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
    }
    const exists = await one(sql, 'SELECT 1 FROM users WHERE lower(email) = lower($1)', [email]);
    if (exists) throw new HttpError(409, 'Det finnes allerede en bruker med den e-postadressen');
    if (b.immich_id && (await one(sql, 'SELECT 1 FROM immich_users WHERE immich_id = $1 AND user_id IS NOT NULL', [b.immich_id]))) {
      throw new HttpError(409, 'Immich-brukeren er allerede koblet til en annen bruker');
    }
    const u = await one<UserRow>(sql, 'INSERT INTO users (email, name, role, password_hash, skjold_sub, avatar_url) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', [
      email, (b.name ?? m?.name ?? '').trim(), b.role === 'admin' ? 'admin' : 'user', b.password ? await hashPassword(b.password) : null, m?.sub ?? null, m?.picture ?? null,
    ]);
    const immich_import = await immichFor(u!.id, b.immich_id);
    return { ...(await withLinks(u!)), ...(immich_import ? { immich_import } : {}) };
  });

  /** Medlemmene i Skjold Cloud, med hvem som alt har en bruker her (for «Skjold Cloud-konto» i «Ny bruker»). */
  f.get('/api/admin/cloud/members', async (req) => {
    requireAdmin(req);
    const members = await app.cloud.members().catch(() => null);
    if (!members) return { paired: false, members: [] };
    const users = await sql.query<{ id: string; email: string; skjold_sub: string | null }>('SELECT id, email, skjold_sub FROM users');
    return {
      paired: true,
      members: members.map((m) => {
        const u = users.find((x) => x.skjold_sub === m.sub) ?? users.find((x) => !x.skjold_sub && m.email && x.email.toLowerCase() === m.email.toLowerCase());
        return { sub: m.sub, email: m.email ?? null, name: m.name ?? '', picture: m.picture ?? null, role: m.role, user_id: u?.id ?? null, linked: Boolean(u?.skjold_sub) };
      }),
    };
  });

  const patchUser = async (me: UserRow, id: string, b: { name?: string; role?: string; is_disabled?: boolean; password?: string; email?: string; skjold_sub?: string | null; immich_id?: string | null; quota_bytes?: number | null; two_factor?: boolean }) => {
    const u = await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [id]);
    if (!u) throw new HttpError(404, 'Brukeren finnes ikke');
    // «Koble Skjold Cloud-konto» (null tar bort koblingen; brukeren må da ha passord for å logge inn).
    if (b.skjold_sub === null) await sql.query('UPDATE users SET skjold_sub = NULL WHERE id = $1', [id]);
    else if (typeof b.skjold_sub === 'string') {
      const m = await cloudMember(b.skjold_sub);
      if (await one(sql, 'SELECT 1 FROM users WHERE skjold_sub = $1 AND id <> $2', [m.sub, id])) throw new HttpError(409, 'Skjold-kontoen er allerede koblet til en annen bruker');
      await sql.query(
        `UPDATE users SET skjold_sub = $2, name = CASE WHEN name = '' THEN $3 ELSE name END,
                avatar_url = CASE WHEN avatar_custom THEN avatar_url ELSE COALESCE($4, avatar_url) END WHERE id = $1`,
        [id, m.sub, m.name ?? '', m.picture ?? null],
      );
    }
    const immich_import = await immichFor(id, b.immich_id);
    if (id === me.id && (b.role === 'user' || b.is_disabled)) throw new HttpError(400, 'Du kan ikke ta fra deg selv administratortilgangen');
    if (typeof b.name === 'string') await sql.query('UPDATE users SET name = $2 WHERE id = $1', [id, b.name.trim()]);
    if (typeof b.email === 'string') {
      if (!validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
      await sql.query('UPDATE users SET email = $2 WHERE id = $1', [id, b.email.trim()]);
    }
    if (b.role === 'admin' || b.role === 'user') await sql.query('UPDATE users SET role = $2 WHERE id = $1', [id, b.role]);
    if (typeof b.is_disabled === 'boolean') {
      await sql.query('UPDATE users SET is_disabled = $2 WHERE id = $1', [id, b.is_disabled]);
      if (b.is_disabled) await sql.query('DELETE FROM sessions WHERE user_id = $1', [id]);
    }
    // Lagringsgrense i byte (null = ingen grense). Er brukeren koblet til Skjold Cloud og eieren styrer grensen der,
    // overskrives den ved neste synk.
    if (b.quota_bytes !== undefined) {
      const q = parseQuota(b.quota_bytes);
      if (q === undefined) throw new HttpError(400, 'Lagringsgrensen må være et positivt tall (byte) eller null');
      await sql.query('UPDATE users SET quota_bytes = $2 WHERE id = $1', [id, q]);
    }
    if (b.password !== undefined) {
      const pp = passwordProblem(b.password);
      if (pp) throw new HttpError(400, pp);
      await sql.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, await hashPassword(b.password)]);
    }
    // Admin kan slå av tofaktor for en bruker som har mistet telefonen og reservekodene (ikke slå den på).
    if (b.two_factor === false) {
      await sql.query(`UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last = 0, totp_recovery = '{}' WHERE id = $1`, [id]);
      ctx.log.warn(`Tofaktor slått av for ${u.email} av administratoren ${me.email}`);
    }
    return { ...(await withLinks((await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [id]))!)), ...(immich_import ? { immich_import } : {}) };
  };

  f.patch('/api/admin/users/:id', async (req) => patchUser(requireAdmin(req), needUuid((req.params as { id: string }).id), (req.body ?? {}) as any));
  f.patch('/api/admin/users', async (req) => {
    const b = (req.body ?? {}) as { id?: string };
    return patchUser(requireAdmin(req), needUuid(b.id), b as any);
  });

  // ---------- Skjold Cloud ----------
  f.post('/api/admin/cloud/pair', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { name?: string };
    try {
      return await app.cloud.start(b.name?.trim() || 'Skjold Bilder');
    } catch (e) {
      throw new HttpError(424, `Kunne ikke starte koblingen: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  f.get('/api/admin/cloud/pair', async (req) => {
    requireAdmin(req);
    return app.cloud.status();
  });
  f.get('/api/admin/cloud', async (req) => {
    requireAdmin(req);
    return app.cloud.status();
  });
  /** Lagre koblingsnøkkelen fra Skjold Cloud. Er serveren ikke koblet, kobler den seg til med en gang. */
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
      throw new HttpError(424, e instanceof Error ? e.message : String(e));
    }
  });
}
