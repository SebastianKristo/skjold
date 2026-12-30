/**
 * Plex-synk (docs/PLEX-SYNK.md, docs/API.md «Plex-synk»). Admin-endepunktene under /api/admin/plex og webhooken
 * POST /api/plex/webhook?key=… (offentlig; nøkkelen er en tilfeldig hemmelighet lagret på serveren).
 * Plex-tokenet sendes aldri ut igjen – bare om det finnes (hasToken).
 */
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { all } from '../db.js';
import { externalStatus, externalUsers, startExternal, connectExternal, disconnectExternal, connection, syncExternal } from '../plex/externalJellyfin.js';
import { engineActive } from '../engine/state.js';
import { getTarget } from '../engine/jellyfin/client.js';
import { getSettings, updateSettings, type Settings } from '../settings.js';
import { localAddressInfo } from '../localAddress.js';
import { badRequest, HttpError, notFound } from '../util/misc.js';
import {
  checkPin, createPin, homeClientId, homeUsers, normalizePlexUrl, PlexError, plexUser, resources, serverInfo, switchHomeUser,
} from '../plex/client.js';
import { clearAll, linkCount, linkedUsers, linkUser, recentLog, unlinkUser, type PlexUserRow } from '../plex/store.js';
import { comparePlex } from '../plex/compare.js';
import { friendly, plexConfigured, startPlexSync, syncNow, syncPlexItem, syncStatus } from '../plex/sync.js';

export const PLEX_PUBLIC = /^\/api\/plex\/webhook$/;

const DIRECTIONS = ['both', 'from-plex', 'to-plex'] as const;

function webhookSecret(): string {
  const s = getSettings().plexWebhookSecret;
  if (s) return s;
  const n = crypto.randomBytes(24).toString('base64url');
  updateSettings({ plexWebhookSecret: n }, { internal: true });
  return n;
}

function webhookUrl(): string {
  const local = localAddressInfo().url;
  const base = (local || getSettings().remoteUrl || '').replace(/\/+$/, '');
  return `${base || 'http://192.168.1.20:7979'}/api/plex/webhook?key=${webhookSecret()}`;
}

/** PlexError → HttpError med samme norske melding (409/400 beholdes, resten blir 502). */
function asHttp(e: unknown): never {
  if (e instanceof PlexError) throw new HttpError(e.status >= 400 && e.status < 500 ? e.status : 502, e.message);
  throw e;
}

/** Kontoen og serveren for et nytt token. Gir feilmeldingen for serveren uten å stoppe innloggingen. */
async function adoptToken(token: string) {
  const account = await plexUser(token).catch(asHttp);
  const prev = getSettings().plexAccount;
  const patch: Partial<Settings> = { plexToken: token, plexAccount: account };
  if (prev && prev.id !== account.id) clearAll(); // en annen Plex-konto: start på nytt
  updateSettings(patch, { internal: true });
  let serverError: string | null = null;
  if (getSettings().plexUrl) serverError = await refreshServer();
  ensureDefaultLink();
  kick();
  return { account, serverError };
}

/** Les serveren på adressen (navn, versjon, maskin-ID). Ny maskin-ID → koblingene gjelder ikke lenger. */
async function refreshServer(): Promise<string | null> {
  const s = getSettings();
  try {
    const info = await serverInfo(s.plexUrl, s.plexToken);
    if (s.plexServer && s.plexServer.machineId !== info.machineId) {
      const users = linkedUsers();
      clearAll();
      // Brukerkoblingene beholdes (samme konto), men alt som var synket mot den gamle serveren glemmes. Server-tokenet til
      // en Plex Home-bruker gjelder bare den gamle serveren; brukerens eget plex.tv-token beholdes, så synken kan hente et
      // nytt fra ressurslisten (før ble det glemt, og profilen ble stående uten token)
      for (const u of users) {
        linkUser(u.user_id, { plexId: u.plex_id, uuid: u.plex_uuid, title: u.plex_title, isMain: !!u.is_main, serverToken: null, userToken: u.user_token });
      }
    }
    updateSettings({ plexServer: info }, { internal: true });
    return null;
  } catch (e) {
    return friendly(e);
  }
}

/** Standard: den første administratoren ↔ Plex-hovedkontoen. */
function ensureDefaultLink() {
  const acc = getSettings().plexAccount;
  if (!acc || linkedUsers().length) return;
  const admin = all<{ id: string }>('SELECT id FROM users WHERE is_admin = 1 ORDER BY created_at LIMIT 1')[0];
  if (admin) linkUser(admin.id, { plexId: acc.id, uuid: acc.uuid, title: acc.title || acc.username, isMain: true, serverToken: null });
}

/** Start en synk i bakgrunnen når alt er klart (full første gang). Pågår en synk, kjøres en ny etter den. */
function kick() {
  const s = getSettings();
  if (!s.plexSyncEnabled || !plexConfigured() || !s.plexServer || (engineActive() && !getTarget()) || !linkedUsers().length) return;
  void syncNow({ again: true }).catch(() => undefined);
}

function overview() {
  const s = getSettings();
  const links = new Map(linkedUsers().map((u) => [u.user_id, u]));
  const users = all<{ id: string; username: string; is_admin: number; is_kid: number | null }>('SELECT id, username, is_admin, is_kid FROM users ORDER BY is_admin DESC, created_at').map((u) => {
    const l = links.get(u.id);
    return {
      id: u.id,
      username: u.username,
      isAdmin: !!u.is_admin,
      isKid: !!u.is_kid,
      plex: l ? { id: l.plex_id, title: l.plex_title, isMain: !!l.is_main, lastSyncAt: l.last_sync_at } : null,
    };
  });
  const names = new Map(users.map((u) => [u.id, u.username]));
  const log = (kind: 'changes' | 'errors', n: number) =>
    recentLog(n, kind).map((r) => ({ at: r.at, user: r.user_id ? names.get(r.user_id) ?? null : null, title: r.title, change: r.change, direction: r.direction }));
  return {
    engineReady: !engineActive() || !!getTarget(),
    builtin: !engineActive(),
    externalJellyfin: externalStatus(),
    url: s.plexUrl,
    hasToken: !!s.plexToken,
    account: s.plexAccount,
    server: s.plexServer,
    direction: s.plexDirection,
    enabled: s.plexSyncEnabled,
    webhookUrl: s.plexToken ? webhookUrl() : null,
    linkedItems: linkCount(),
    users,
    status: syncStatus(),
    log: log('changes', 20),
    errors: log('errors', 5),
  };
}

/** Plukk ut `payload` fra en multipart-kropp (Plex sender JSON-en der, og et bilde ved siden av). */
export function multipartPayload(body: Buffer, contentType: string): string | null {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!m) return null;
  const boundary = `--${(m[1] ?? m[2])!.trim()}`;
  const text = body.toString('latin1');
  for (const part of text.split(boundary)) {
    const head = part.indexOf('\r\n\r\n');
    if (head < 0) continue;
    if (!/name="payload"/i.test(part.slice(0, head))) continue;
    const value = part.slice(head + 4).replace(/\r\n$/, '');
    return Buffer.from(value, 'latin1').toString('utf8');
  }
  return null;
}

/** Hvilken koblet Skjold-bruker hører webhooken til? (Eieren av serveren kommer som Account.id 1.) */
function userForAccount(account: { id?: number | string; title?: string } | undefined): PlexUserRow | null {
  const users = linkedUsers();
  if (!account) return null;
  const id = Number(account.id);
  const byId = users.find((u) => u.plex_id === id);
  if (byId) return byId;
  const acc = getSettings().plexAccount;
  const main = users.find((u) => u.is_main);
  if (main && (id === 1 || (account.title && acc && [acc.title, acc.username].includes(account.title)))) return main;
  return users.find((u) => account.title && u.plex_title === account.title) ?? null;
}

const SYNC_EVENTS = new Set(['media.scrobble', 'media.stop', 'media.pause']);

export default async function plexRoutes(app: FastifyInstance) {
  startPlexSync();
  startExternal();
  // Plex sender webhooken som multipart (payload + et lite bilde)
  app.addContentTypeParser(/^multipart\/form-data/i, { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (_req, body, done) => done(null, body));

  const admin = { preHandler: async (req: FastifyRequest) => requireAdmin(req) };

  app.get('/api/admin/plex', admin, async () => overview());
  type Server = { url: string; key: string };
  app.post<{ Body: Server }>('/api/admin/jellyfin-sync/users', admin, async (req) => externalUsers(connection(req.body)));
  app.put<{ Body: Server & { userId: string; remoteId: string } }>('/api/admin/jellyfin-sync', admin, async (req) => {
    const s = connection(req.body);
    await connectExternal(String(req.body.userId), String(req.body.remoteId), s);
    return overview();
  });
  app.delete<{ Params: { id: string } }>('/api/admin/jellyfin-sync/:id', admin, async (req) => {
    disconnectExternal(req.params.id);
    return overview();
  });
  app.post<{ Params: { id: string } }>('/api/admin/jellyfin-sync/:id', admin, async (req) => {
    await syncExternal(req.params.id);
    return overview();
  });

  app.put<{ Body: { url?: string; token?: string; direction?: string; enabled?: boolean } }>('/api/admin/plex', admin, async (req) => {
    const b = req.body ?? {};
    const patch: Partial<Settings> = {};
    if (b.direction !== undefined) {
      if (!DIRECTIONS.includes(b.direction as any)) throw badRequest('Retningen må være both, from-plex eller to-plex');
      patch.plexDirection = b.direction as Settings['plexDirection'];
    }
    if (b.enabled !== undefined) {
      if (typeof b.enabled !== 'boolean') throw badRequest('enabled må være true eller false');
      patch.plexSyncEnabled = b.enabled;
    }
    let urlChanged = false;
    if (b.url !== undefined) {
      const url = normalizePlexUrl(b.url);
      if (url && !/^https?:\/\/[^\s/]+/i.test(url)) throw badRequest('Adressen må se ut som http://192.168.1.20:32400');
      urlChanged = url !== getSettings().plexUrl;
      patch.plexUrl = url;
    }
    updateSettings(patch, { internal: true });
    let serverError: string | null = null;
    const typed = typeof b.token === 'string' ? b.token.trim() : '';
    if (typed && !/^•+$/.test(typed)) serverError = (await adoptToken(typed)).serverError;
    else if (urlChanged && getSettings().plexUrl && getSettings().plexToken) {
      serverError = await refreshServer();
      kick();
    }
    return { ...overview(), serverError };
  });

  app.post<{ Body: { url?: string; token?: string } }>('/api/admin/plex/test', admin, async (req) => {
    const url = normalizePlexUrl(req.body?.url ?? getSettings().plexUrl);
    if (!url) return { ok: false, error: 'Skriv inn adressen til Plex-serveren først (f.eks. http://192.168.1.20:32400)' };
    const typed = String(req.body?.token ?? '').trim();
    const token = typed && !/^•+$/.test(typed) ? typed : getSettings().plexToken;
    if (!token) return { ok: false, error: 'Logg inn med Plex (eller lim inn et token) før du tester' };
    try {
      const info = await serverInfo(url, token);
      return { ok: true, url, name: info.name, version: info.version, machineId: info.machineId };
    } catch (e) {
      return { ok: false, url, error: friendly(e) };
    }
  });

  // «Logg inn med Plex»: PIN-flyten. Nettleseren åpner authUrl, siden spør /pin/:id til tokenet finnes.
  app.post('/api/admin/plex/pin', admin, async () => createPin().catch(asHttp));
  app.get<{ Params: { id: string } }>('/api/admin/plex/pin/:id', admin, async (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw notFound();
    const token = await checkPin(id).catch(asHttp);
    if (!token) return { done: false };
    const r = await adoptToken(token);
    return { done: true, account: r.account, serverError: r.serverError, overview: overview() };
  });

  // Serverne kontoen har (for «Finn servere»): lokale adresser først
  app.get('/api/admin/plex/servers', admin, async () => {
    const token = getSettings().plexToken;
    if (!token) throw new HttpError(409, 'Logg inn med Plex først');
    const list = await resources(token).catch(asHttp);
    return list.map((r) => ({
      name: r.name,
      owned: r.owned,
      machineId: r.clientIdentifier,
      connections: [...r.connections].sort((a, b) => Number(b.local) - Number(a.local)).map((c) => ({ uri: c.uri, local: c.local })),
    }));
  });

  // Plex-brukerne man kan koble til: hovedkontoen og Plex Home-brukerne
  app.get('/api/admin/plex/accounts', admin, async () => {
    const s = getSettings();
    if (!s.plexToken || !s.plexAccount) throw new HttpError(409, 'Logg inn med Plex først');
    const home = await homeUsers(s.plexToken).catch(() => []);
    const main = { id: s.plexAccount.id, title: s.plexAccount.title || s.plexAccount.username, isMain: true, protected: false };
    return [main, ...home.filter((h) => h.id !== s.plexAccount!.id).map((h) => ({ id: h.id, title: h.title, isMain: false, protected: h.protected }))];
  });

  app.put<{ Params: { userId: string }; Body: { plexUserId?: number | null; pin?: string } }>('/api/admin/plex/users/:userId', admin, async (req) => {
    const s = getSettings();
    const userId = req.params.userId;
    if (!all('SELECT id FROM users WHERE id = ?', userId).length) throw notFound('Brukeren finnes ikke');
    const pid = req.body?.plexUserId;
    if (pid === null || pid === undefined) {
      unlinkUser(userId);
      return overview();
    }
    if (!s.plexToken || !s.plexAccount) throw new HttpError(409, 'Logg inn med Plex først');
    if (Number(pid) === s.plexAccount.id) {
      linkUser(userId, { plexId: s.plexAccount.id, uuid: s.plexAccount.uuid, title: s.plexAccount.title || s.plexAccount.username, isMain: true, serverToken: null });
    } else {
      const home = await homeUsers(s.plexToken).catch(asHttp);
      const h = home.find((x) => x.id === Number(pid));
      if (!h) throw notFound('Fant ikke Plex-brukeren i Plex Home');
      const userToken = await switchHomeUser(s.plexToken, h.uuid, req.body?.pin).catch(asHttp);
      // Tokenet til serveren for denne brukeren (står i ressurslisten hans); ellers brukes plex.tv-tokenet
      let serverToken = userToken;
      try {
        const own = (await resources(userToken, homeClientId(h.uuid))).find((r) => r.clientIdentifier === s.plexServer?.machineId);
        if (own?.accessToken) serverToken = own.accessToken;
      } catch {
        /* reserve: plex.tv-tokenet */
      }
      linkUser(userId, { plexId: h.id, uuid: h.uuid, title: h.title, isMain: false, serverToken, userToken });
    }
    kick();
    return overview();
  });

  // «Synk nå»; med userId bare den profilen, med reset glemmes det som er husket for profilen først («Synk alt på nytt»)
  app.post<{ Body: { full?: boolean; userId?: string; reset?: boolean } }>('/api/admin/plex/sync', admin, async (req) => {
    if (!plexConfigured()) throw new HttpError(409, 'Plex er ikke koblet til ennå');
    const b = req.body ?? {};
    const userId = typeof b.userId === 'string' && b.userId ? b.userId : undefined;
    if (userId && !linkedUsers().some((u) => u.user_id === userId)) throw notFound('Profilen er ikke koblet til en Plex-bruker');
    if (b.reset && !userId) throw badRequest('Velg profilen som skal synkes på nytt');
    void syncNow({ full: !!b.full || !!b.reset, onlyUser: userId, reset: !!b.reset }).catch(() => undefined);
    return overview();
  });

  // «Sammenlign med Plex»: Plex' egen «Fortsett å se» for profilen, element for element mot Skjold
  app.get<{ Querystring: { userId?: string; limit?: string } }>('/api/admin/plex/compare', admin, async (req) => {
    if (!plexConfigured()) throw new HttpError(409, 'Plex er ikke koblet til ennå');
    if (engineActive() && !getTarget()) throw new HttpError(409, 'Jellyfin-motoren er ikke klar');
    const userId = String(req.query.userId ?? '');
    if (!userId) throw badRequest('Velg en profil');
    const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 30));
    return comparePlex(userId, limit).catch(asHttp);
  });

  // «Synk dette»: synk elementet nå (matcher det først hvis det mangler kobling). Sitter det fast (ulike sider, men ingen
  // endret siden forrige synk), glemmes det som er husket, så det sammenlignes på nytt.
  app.post<{ Body: { userId?: string; ratingKey?: string } }>('/api/admin/plex/compare/sync', admin, async (req) => {
    if (!plexConfigured()) throw new HttpError(409, 'Plex er ikke koblet til ennå');
    const userId = String(req.body?.userId ?? '');
    const ratingKey = String(req.body?.ratingKey ?? '');
    if (!/^\d+$/.test(ratingKey)) throw badRequest('Ugyldig Plex-element');
    const user = linkedUsers().find((u) => u.user_id === userId);
    if (!user) throw notFound('Profilen er ikke koblet til en Plex-bruker');
    try {
      const r = await syncPlexItem(user, ratingKey, { unstick: true });
      const errors = r.errors ? recentLog(1, 'errors')[0]?.change ?? null : null;
      return { ok: !r.errors, matched: r.matched > 0, toSkjold: r.toSkjold, toPlex: r.toPlex, error: errors };
    } catch (e) {
      return { ok: false, matched: false, toSkjold: 0, toPlex: 0, error: friendly(e) };
    }
  });

  app.delete('/api/admin/plex', admin, async () => {
    clearAll();
    updateSettings({ plexToken: '', plexAccount: null, plexServer: null, plexWebhookSecret: '' }, { internal: true });
    return overview();
  });

  // Webhook fra Plex (Plex Pass): media.scrobble / media.stop / media.pause → synk elementet med en gang
  app.post<{ Querystring: { key?: string } }>('/api/plex/webhook', async (req, reply) => {
    const key = String(req.query.key ?? '');
    const secret = getSettings().plexWebhookSecret;
    const a = Buffer.from(key);
    const b = Buffer.from(secret);
    if (!secret || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return reply.code(404).send({ error: 'Ikke funnet' });
    let payload: any = null;
    try {
      const ct = String(req.headers['content-type'] ?? '');
      if (Buffer.isBuffer(req.body)) payload = JSON.parse(multipartPayload(req.body, ct) ?? 'null');
      else if (req.body && typeof req.body === 'object') payload = (req.body as any).payload ? JSON.parse((req.body as any).payload) : req.body;
    } catch {
      return reply.code(400).send({ error: 'Ugyldig webhook fra Plex' });
    }
    const event = String(payload?.event ?? '');
    const rk = payload?.Metadata?.ratingKey;
    if (!SYNC_EVENTS.has(event) || !rk || !['movie', 'episode'].includes(payload?.Metadata?.type)) return { ok: true, ignored: true };
    const s = getSettings();
    if (!s.plexSyncEnabled || s.plexDirection === 'to-plex') return { ok: true, ignored: true };
    if (payload?.Server?.uuid && s.plexServer?.machineId && payload.Server.uuid !== s.plexServer.machineId) return { ok: true, ignored: true };
    const user = userForAccount(payload?.Account);
    if (!user) return { ok: true, ignored: true };
    try {
      const r = await syncPlexItem(user, String(rk));
      return { ok: true, toSkjold: r.toSkjold };
    } catch (e) {
      return { ok: false, error: friendly(e) };
    }
  });
}
