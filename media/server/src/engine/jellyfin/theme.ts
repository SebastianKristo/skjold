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
import { onLibraryChanged } from '../../libraryChanges.js';
import { wantsAdminInfo } from '../../routes/theme.js';
import { jellyfinThemeInfo, localPathFor } from './themeEdit.js';

export interface JfTheme {
  ownerId: string;
  title: string;
  themeId: string;
  /** Stien slik Jellyfin ser den */
  path: string | null;
  /** Samme fil sett fra Skjold (samme montering, eller oversatt fra bibliotekmappen), eller null */
  localPath: string | null;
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
    const jfPath: string | null = first.Path ?? null;
    const localPath = jfPath ? await localPathFor(jfPath).catch(() => null) : null;
    // Når Skjold ser filen, endres taggen med filen med en gang (en byttet theme.mp3 får ny adresse før Jellyfin har oppdatert)
    let stamp = '';
    if (localPath) {
      try {
        const st = fs.statSync(localPath);
        stamp = `${Math.floor(st.mtimeMs).toString(36)}${st.size.toString(36)}`;
      } catch {
        /* borte: ingen stempel */
      }
    }
    const tag = [String(first.Id).slice(0, 12), first.Etag ?? first.DateModified ?? '', stamp].filter(Boolean).join('-').replace(/[^\w-]/g, '');
    return { ownerId, title, themeId: String(first.Id), path: jfPath, localPath, tag };
  });
}

export function forgetThemes() {
  cache.clear();
}

/* ───────────── Nye serier og filmer får temasangen med en gang
 * Theme Songs laster bare ned når oppgaven «Download Theme Songs» kjører (én gang i døgnet). En ny serie var derfor
 * stille i opptil et døgn (eieren 4.12.2026, «12 12 12»). Når biblioteket får noe nytt (libraryChanges.ts), starter
 * Skjold oppgaven litt etterpå, så Jellyfin rekker å hente metadata først. Høyst én gang per halvtime. */
export const themeFetchTiming = { delayMs: 2 * 60_000, minGapMs: 30 * 60_000 };
let fetchTimer: NodeJS.Timeout | null = null;
let lastFetchAt = 0;
let unsubscribeThemeFetch: (() => void) | null = null;

const isThemeSongsTask = (t: Dto) => /theme\s*songs?/i.test(`${t.Key ?? ''} ${t.Name ?? ''} ${t.Category ?? ''}`);

/** Starter Theme Songs-oppgaven i Jellyfin. Gir navnet på oppgaven, eller null når pluginen ikke finnes. */
export async function runThemeSongsTask(): Promise<{ name: string; alreadyRunning: boolean } | null> {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  const t = tasks.find(isThemeSongsTask);
  if (!t?.Id) return null;
  const alreadyRunning = t.State === 'Running';
  if (!alreadyRunning) await jf('POST', `/ScheduledTasks/Running/${t.Id}`);
  lastFetchAt = Date.now();
  forgetThemes();
  return { name: String(t.Name ?? 'Download Theme Songs'), alreadyRunning };
}

/** Noe nytt i biblioteket: hent temasanger om litt (samler flere endringer til én kjøring). */
export function scheduleThemeSongsFetch() {
  if (!themeMusicEnabled()) return;
  if (fetchTimer) clearTimeout(fetchTimer);
  const wait = Math.max(themeFetchTiming.delayMs, lastFetchAt + themeFetchTiming.minGapMs - Date.now());
  fetchTimer = setTimeout(() => {
    fetchTimer = null;
    runThemeSongsTask()
      .then((r) => r && !r.alreadyRunning && console.log(`[temamusikk] nytt i biblioteket – startet «${r.name}» i Jellyfin`))
      .catch(() => undefined); // Jellyfin nede eller pluginen mangler: prøver igjen ved neste nye element
  }, wait);
  fetchTimer.unref?.();
}

/** Kalles én gang ved oppstart (admin/index.ts). */
export function startThemeSongsAutoFetch() {
  if (unsubscribeThemeFetch) return;
  unsubscribeThemeFetch = onLibraryChanged((c) => {
    // Bare når noe er lagt til («1 ny», «3 nye»), ikke når noe bare er fjernet
    if (!c.summary || / nye?\b/.test(c.summary)) scheduleThemeSongsFetch();
  });
}

/** For testene. */
export function resetThemeSongsAutoFetch() {
  unsubscribeThemeFetch?.();
  unsubscribeThemeFetch = null;
  if (fetchTimer) clearTimeout(fetchTimer);
  fetchTimer = null;
  lastFetchAt = 0;
}

async function sendTheme(req: FastifyRequest, reply: FastifyReply, t: JfTheme) {
  const etag = `"t-${t.tag}"`;
  reply.header('Cache-Control', 'private, max-age=86400');
  reply.header('ETag', etag);
  if (req.headers['if-none-match'] === etag) return reply.code(304).send();
  // Samme mapper som Jellyfin (den medfølgende motoren, eller samme montering): send filen direkte
  if (t.localPath && fs.existsSync(t.localPath)) return sendFileRange(req, reply, t.localPath, mimeForTheme(t.localPath));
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
    // ?admin=1 (administratorer): hvor sangen hører hjemme og om Skjold kan endre den (themeEdit.ts)
    if (wantsAdminInfo(req)) {
      reply.header('Cache-Control', 'private, no-cache');
      return jellyfinThemeInfo(req.user.id, p.id!, true);
    }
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
  // «Hent temasanger nå» (Forside og visning › Temamusikk)
  app.post('/api/plugins/theme-songs/run', opts, async () => {
    const r = await runThemeSongsTask();
    if (!r) throw new HttpError(409, 'Fant ikke oppgaven til Theme Songs i Jellyfin. Er pluginen installert, og er Jellyfin startet på nytt etterpå?');
    return { ok: true, task: r.name, alreadyRunning: r.alreadyRunning };
  });
}
