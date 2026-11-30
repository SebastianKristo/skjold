/**
 * Temamusikk med Jellyfin som motor (docs/API.md «Temamusikk»). Jellyfin finner temasangene selv: `theme.mp3` og
 * `theme-music/` ved siden av mediene, og sanger som pluginen «Theme Songs» har lastet ned. Skjold spør med brukerens
 * Jellyfin-bruker (så tilgangen til biblioteket gjelder) og strømmer den første sangen gjennom seg selv – nøkkelen til
 * Jellyfin forlater aldri serveren.
 */
import fs from 'node:fs';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sendFileRange } from '../../routes/playback.js';
import { HttpError, notFound } from '../../util/misc.js';
import { NO_THEME, ShortCache, mimeForTheme, themeAudioUrl, themeMusicEnabled, type ThemeInfo } from '../../theme.js';
import { on } from '../router.js';
import { jf, jfFetch } from './client.js';
import { getDto } from './items.js';
import { jfUser } from './users.js';
import type { Dto } from './map.js';
import { THEME_SONGS, THEME_SONGS_REPOSITORY, pluginStatus } from './plugins.js';

interface JfTheme {
  ownerId: string;
  title: string;
  themeId: string;
  path: string | null;
  tag: string;
}

const cache = new ShortCache<JfTheme | null>(2 * 60_000);

/** Temasangen til et element for en Skjold-bruker (sesonger og episoder bruker serien), eller null. */
export async function jellyfinTheme(userId: string, id: string): Promise<JfTheme | null> {
  const d = await getDto(userId, id); // 404 når brukeren ikke har tilgang til biblioteket
  let ownerId: string;
  let title: string;
  if (d.Type === 'Movie' || d.Type === 'Series') {
    ownerId = d.Id;
    title = d.Name;
  } else if ((d.Type === 'Season' || d.Type === 'Episode') && d.SeriesId) {
    ownerId = d.SeriesId;
    title = d.SeriesName ?? d.Name;
  } else return null;
  return cache.get(`${userId}:${ownerId}`, async () => {
    const uid = await jfUser(userId);
    const r = await jf<{ Items?: Dto[] }>('GET', `/Items/${ownerId}/ThemeSongs`, { query: { userId: uid, inheritFromParent: true } }).catch((e) => {
      if (e instanceof HttpError && e.statusCode === 404) return { Items: [] };
      throw e;
    });
    const first = r?.Items?.[0];
    if (!first?.Id) return null;
    const tag = [String(first.Id).slice(0, 12), first.Etag ?? first.DateModified ?? ''].filter(Boolean).join('-').replace(/[^\w-]/g, '');
    return { ownerId, title, themeId: String(first.Id), path: first.Path ?? null, tag };
  });
}

export function forgetThemes() {
  cache.clear();
}

async function sendTheme(req: FastifyRequest, reply: FastifyReply, t: JfTheme) {
  const etag = `"t-${t.tag}"`;
  reply.header('Cache-Control', 'private, max-age=86400');
  reply.header('ETag', etag);
  if (req.headers['if-none-match'] === etag) return reply.code(304).send();
  // Samme mapper som Jellyfin (den medfølgende motoren, eller samme montering): send filen direkte
  if (t.path && fs.existsSync(t.path)) return sendFileRange(req, reply, t.path, mimeForTheme(t.path));
  const res = await jfFetch('GET', `/Audio/${t.themeId}/stream`, {
    query: { static: true },
    headers: req.headers.range ? { Range: String(req.headers.range) } : {},
    timeoutMs: 10 * 60_000,
  });
  if (!res.ok && res.status !== 206) throw notFound('Ingen temamusikk');
  reply.code(res.status);
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = res.headers.get(h);
    if (v) reply.header(h, v);
  }
  if (!res.headers.get('content-type') && t.path) reply.header('content-type', mimeForTheme(t.path));
  if (!res.body) return reply.send();
  return reply.send(Readable.fromWeb(res.body as any));
}

export function registerTheme() {
  on('GET', '/api/items/:id/theme', async (req, reply, p): Promise<ThemeInfo> => {
    reply.header('Cache-Control', 'private, max-age=60');
    if (!themeMusicEnabled()) return NO_THEME;
    const t = await jellyfinTheme(req.user.id, p.id!);
    if (!t) return NO_THEME;
    return { available: true, url: themeAudioUrl(t.ownerId, t.tag), title: t.title, ownerId: t.ownerId };
  });

  on('GET', '/api/items/:id/theme/audio', async (req, reply, p) => {
    if (!themeMusicEnabled()) throw notFound();
    const t = await jellyfinTheme(req.user.id, p.id!);
    if (!t) throw notFound('Ingen temamusikk');
    return sendTheme(req, reply, t);
  });
}

/* ───────────── Pluginen «Theme Songs» (Innstillinger › Biblioteker › Temamusikk) */

const norm = (g: unknown) => String(g ?? '').replace(/-/g, '').toLowerCase();
const isThemeSongs = (guid: unknown, name: unknown) => norm(guid) === norm(THEME_SONGS.guid) || /^theme\s*songs$/i.test(String(name ?? '').trim());

export interface ThemeSongsStatus {
  installed: boolean;
  installedVersion: string | null;
  /** active | restart | disabled | malfunctioned | … (som /api/plugins) */
  status: string | null;
  /** finnes i en av plugin-kildene, så den kan installeres med ett klikk */
  inCatalog: boolean;
  version: string | null;
  repositoryName: string | null;
  /** kilden pluginen kommer fra (vises når den ikke finnes i kildene) */
  repository: { name: string; url: string };
}

export async function themeSongsStatus(): Promise<ThemeSongsStatus> {
  const [plugins, packages] = await Promise.all([
    jf<Dto[]>('GET', '/Plugins'),
    jf<Dto[]>('GET', '/Packages', { timeoutMs: 60_000 }).catch(() => [] as Dto[]),
  ]);
  const inst = plugins.find((p) => isThemeSongs(p.Id, p.Name));
  const pkg = packages.find((p) => isThemeSongs(p.guid, p.name));
  const v = pkg?.versions?.[0];
  return {
    installed: !!inst,
    installedVersion: inst?.Version ?? null,
    status: inst ? pluginStatus(inst.Status) : null,
    inCatalog: !!pkg,
    version: v?.version ?? null,
    repositoryName: v?.repositoryName ?? null,
    repository: THEME_SONGS_REPOSITORY,
  };
}

export function registerThemeSongsRoutes(app: FastifyInstance, guard: (req: any) => void) {
  const opts = { preHandler: async (req: any) => guard(req) };
  app.get('/api/plugins/theme-songs', opts, async () => themeSongsStatus());
  app.post('/api/plugins/theme-songs/install', opts, async () => {
    const packages = await jf<Dto[]>('GET', '/Packages', { timeoutMs: 60_000 });
    const pkg = packages.find((p) => isThemeSongs(p.guid, p.name));
    if (!pkg) {
      throw new HttpError(409, `Theme Songs finnes ikke i plugin-kildene. Legg til kilden «${THEME_SONGS_REPOSITORY.name}» under Metadata og plugins › Plugin-kilder først.`);
    }
    const v = pkg.versions?.[0];
    await jf('POST', `/Packages/Installed/${encodeURIComponent(pkg.name)}`, {
      query: { assemblyGuid: pkg.guid, version: v?.version, repositoryUrl: v?.repositoryUrl },
      timeoutMs: 300_000,
    });
    forgetThemes();
    return { ok: true, restartRequired: true };
  });
}
