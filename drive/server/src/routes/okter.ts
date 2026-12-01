import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { createSession, enhetNavn, Innloggingssperre, meUser, sha256, sperretMelding } from '../auth.js';
import { HttpError, clearCookie, parseCookies, requireUser, sessionCookie, str } from '../http.js';
import { PASSKEY_COOKIE, Passkeys, UTFORDRING_MS } from '../passkey.js';

/**
 * Påloggede enheter (økter) og egne passkeyer for Drive. Se drive/docs/KONTRAKT.md.
 * Øktene vises med en kort offentlig id (pub_id), aldri med tokenet eller hashen av det.
 */
export function oktRoutes(f: FastifyInstance, app: App) {
  const { db } = app.ctx;
  const passkeys = new Passkeys(db);
  const sperre = new Innloggingssperre({ hva: 'Drive passkey', logg: (m) => app.ctx.log.warn(m) });
  const secure = (req: FastifyRequest) =>
    (app.ctx.config.publicUrl ?? '').startsWith('https:') || String(req.headers['x-forwarded-proto'] ?? req.protocol) === 'https';

  /** Bare med en ekte økt (ikke app-passord eller tjenestetoken). */
  const kreverOkt = (req: FastifyRequest) => {
    const u = requireUser(req);
    if (!req.token || !u.session_pub) throw new HttpError(401, 'Du må logge inn');
    return u;
  };

  // ---------- påloggede enheter ----------
  interface OktRow { pub_id: string; device_name: string | null; user_agent: string | null; ip: string | null; method: string | null; skjold: number; created_at: number; last_seen_at: number; token_hash: string }

  f.get('/api/me/sessions', async (req) => {
    const u = kreverOkt(req);
    const rows = db.all<OktRow>('SELECT * FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC', u.id);
    return {
      sessions: rows.map((s) => ({
        id: s.pub_id,
        device: enhetNavn(s.user_agent, s.device_name),
        device_name: s.device_name,
        ip: s.ip,
        method: s.method ?? (s.skjold ? 'skjold' : 'passord'),
        created_at: s.created_at,
        last_seen_at: s.last_seen_at,
        current: s.pub_id === u.session_pub,
      })),
    };
  });

  /** Logg ut én økt. Bare egne økter: andres gir 404, som om de ikke fantes. */
  f.delete('/api/me/sessions/:id', async (req, reply) => {
    const u = kreverOkt(req);
    const id = String((req.params as { id: string }).id ?? '');
    const s = db.get<OktRow>('SELECT token_hash, pub_id FROM sessions WHERE pub_id = ? AND user_id = ?', id, u.id);
    if (!s) throw new HttpError(404, 'Økten finnes ikke');
    await app.godkjenn.glem(s.token_hash).catch(() => undefined);
    db.run('DELETE FROM sessions WHERE token_hash = ? AND user_id = ?', s.token_hash, u.id);
    const denne = s.pub_id === u.session_pub;
    if (denne) reply.header('set-cookie', clearCookie(secure(req)));
    return { ok: true, current: denne };
  });

  /** Logg ut alle andre økter. Kontor-nøklene som er bundet til dem, slutter å virke. App-passordene står. */
  f.post('/api/me/sessions/logout-others', async (req) => {
    const u = kreverOkt(req);
    const andre = db.all<{ token_hash: string }>('SELECT token_hash FROM sessions WHERE user_id = ? AND pub_id <> ?', u.id, u.session_pub!);
    for (const s of andre) await app.godkjenn.glem(s.token_hash).catch(() => undefined);
    const r = db.run('DELETE FROM sessions WHERE user_id = ? AND pub_id <> ?', u.id, u.session_pub!);
    return { ok: true, removed: Number(r.changes) };
  });

  // ---------- egne passkeyer (lokale brukere) ----------
  f.get('/api/me/passkeys', async (req) => {
    const u = requireUser(req);
    return { passkeys: passkeys.liste(u.id), can_register: !u.skjold_sub };
  });

  f.post('/api/me/passkeys/register/options', async (req) => {
    const u = kreverOkt(req);
    return passkeys.registreringsvalg(req, u, sha256(req.token!));
  });

  f.post('/api/me/passkeys/register/verify', async (req) => {
    const u = kreverOkt(req);
    return passkeys.registrer(u, sha256(req.token!), (req.body ?? {}) as any);
  });

  f.patch('/api/me/passkeys/:id', async (req) => {
    const u = requireUser(req);
    return passkeys.giNavn(u.id, (req.params as { id: string }).id, (req.body as { name?: unknown } | undefined)?.name);
  });

  f.delete('/api/me/passkeys/:id', async (req) => {
    const u = requireUser(req);
    passkeys.slett(u.id, (req.params as { id: string }).id);
    return { ok: true };
  });

  // ---------- «Logg inn med passkey» (åpent) ----------
  // Enkel grense på hvor mange utfordringer én IP kan be om (30 i minuttet).
  const valgTeller = new Map<string, { n: number; fra: number }>();
  const pkCookie = (verdi: string, req: FastifyRequest, maxAge: number) =>
    `${PASSKEY_COOKIE}=${verdi}; Path=/api/auth/passkey; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`;

  f.post('/api/auth/passkey/options', async (req, reply) => {
    const nå = Date.now();
    if (valgTeller.size > 10_000) valgTeller.clear();
    const t = valgTeller.get(req.ip);
    const n = t && nå - t.fra < 60_000 ? t.n + 1 : 1;
    valgTeller.set(req.ip, { n, fra: t && n > 1 ? t.fra : nå });
    if (n > 30) throw new HttpError(429, sperretMelding(60_000 - (nå - (t?.fra ?? nå))), { retry_after: 60 });
    const { challengeId, options, binding } = await passkeys.innloggingsvalg(req);
    reply.header('set-cookie', pkCookie(binding, req, UTFORDRING_MS / 1000));
    return { challengeId, options };
  });

  f.post('/api/auth/passkey/verify', async (req, reply) => {
    const b = (req.body ?? {}) as { challengeId?: unknown; response?: any; device_name?: string };
    const nøkkel = `passkey:${String(b.response?.id ?? '').slice(0, 200)}`;
    const vent = sperre.vent(req.ip, nøkkel);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    const binding = parseCookies(req.headers.cookie)[PASSKEY_COOKIE];
    let u;
    try {
      u = await passkeys.loggInn(b.challengeId, binding, b.response);
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) sperre.feilet(req.ip, nøkkel);
      throw e;
    }
    sperre.lyktes(req.ip, nøkkel);
    const token = createSession(db, u.id, { device: str(b.device_name) ?? 'web', method: 'passkey', userAgent: str(req.headers['user-agent']) ?? null, ip: req.ip });
    reply.header('set-cookie', [sessionCookie(token, secure(req)), pkCookie('', req, 0)]);
    return { token, user: meUser(db, u) };
  });
}
