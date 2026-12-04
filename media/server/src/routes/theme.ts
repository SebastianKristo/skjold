// Temamusikk for den innebygde motoren (docs/API.md «Temamusikk»). Jellyfin-motoren tar de samme rutene i
// engine/jellyfin/theme.ts og engine/jellyfin/themeEdit.ts. Barnefilteret (profiles/hooks.ts) stopper elementer over
// profilens aldersgrense. «Legg til temasang …» (PUT/POST/DELETE, bare administratorer) lagrer i mappen (themeFiles.ts).
import fs from 'node:fs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { get } from '../db.js';
import { getItem } from '../items.js';
import type { ItemRow } from '../metadata/matcher.js';
import { HttpError, notFound } from '../util/misc.js';
import { NO_THEME, builtinTheme, clearThemeCache, mimeForTheme, ownerOf, themeAudioUrl, themeMusicEnabled, type ThemeAdminInfo, type ThemeInfo } from '../theme.js';
import {
  THEME_UPLOAD_MAX_BYTES, THEME_UPLOAD_MB, fetchThemeAudio, folderProblem, notInFolder, removeThemeFiles, rootThemeFiles, saveThemeFile, themeFromRequest, type ThemeOwnerWord,
} from '../themeFiles.js';
import { sendFileRange } from './playback.js';

/** Med `?admin=1` får administratorer vite hvor sangen hører hjemme og om Skjold kan endre den. */
export const wantsAdminInfo = (req: FastifyRequest) => !!req.user?.isAdmin && /^(1|true)$/.test(String((req.query as Record<string, unknown> | undefined)?.admin ?? ''));

export const noThemeReason = (jellyfin: boolean) =>
  !themeMusicEnabled()
    ? 'Temamusikk er slått av for serveren (Innstillinger › Biblioteker › Temamusikk).'
    : jellyfin
      ? 'Ingen temasang funnet. Theme Songs fant ingen sang – det er vanlig for helt nye serier og filmer.'
      : 'Ingen temasang funnet. Legg theme.mp3 i mappen, eller legg til en her.';

interface BuiltinOwner {
  owner: ItemRow;
  kind: ThemeOwnerWord;
  dir: string | null;
  problem: string | null;
}

function builtinOwner(id: string): BuiltinOwner {
  const item = getItem(id);
  if (!item) throw notFound();
  const owner = ownerOf(item);
  if (!owner) throw new HttpError(404, 'Temasang kan bare legges til serier og filmer');
  const kind: ThemeOwnerWord = owner.type === 'movie' ? 'filmen' : 'serien';
  let dir = owner.path ?? null;
  try {
    if (dir && fs.statSync(dir).isFile()) dir = null;
  } catch {
    /* finnes ikke: folderProblem sier fra */
  }
  if (owner.type === 'movie' && owner.path) {
    const shared = get<{ c: number }>("SELECT COUNT(*) AS c FROM items WHERE type = 'movie' AND path = ?", owner.path)!.c;
    if (shared > 1) return { owner, kind, dir, problem: 'Filmen ligger i samme mappe som andre filmer. Legg den i en egen mappe først, så temasangen bare hører til denne filmen.' };
  }
  return { owner, kind, dir, problem: folderProblem(dir, kind, owner.path ?? '?') };
}

function builtinAdminInfo(b: BuiltinOwner, available: boolean): ThemeAdminInfo {
  return {
    ownerId: b.owner.id,
    ownerType: b.owner.type === 'movie' ? 'movie' : 'show',
    ownerTitle: b.owner.title,
    folder: b.owner.path ?? null,
    file: rootThemeFiles(b.problem ? null : b.dir)[0] ?? null,
    canEdit: !b.problem,
    problem: b.problem,
    enabled: themeMusicEnabled(),
    reason: available ? null : noThemeReason(false),
  };
}

async function builtinInfo(item: ItemRow, admin: boolean): Promise<ThemeInfo> {
  const t = themeMusicEnabled() ? await builtinTheme(item) : null;
  const info: ThemeInfo = t ? { available: true, url: themeAudioUrl(t.ownerId, t.tag), title: t.title, ownerId: t.ownerId } : { ...NO_THEME };
  if (admin && ownerOf(item)) info.admin = builtinAdminInfo(builtinOwner(item.id), !!t);
  return info;
}

/** Feilene fra innholdsparserne på norsk (resten som i index.ts). */
function themeErrors(app: FastifyInstance) {
  app.setErrorHandler((err: any, req, reply) => {
    let e = err;
    if (err?.code === 'FST_ERR_CTP_BODY_TOO_LARGE') e = new HttpError(413, `Lydfilen er for stor (maks ${THEME_UPLOAD_MB} MB)`);
    else if (err?.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') e = new HttpError(415, 'Send lydfilen som audio/* (mp3, m4a, ogg, opus, flac eller wav), eller { "url": … } som JSON');
    const status = e instanceof HttpError ? e.statusCode : (e.statusCode ?? 500);
    if (status >= 500) req.log.error(e);
    reply.code(status).send({ error: e.message ?? 'Serverfeil' });
  });
}

export default async function themeRoutes(app: FastifyInstance) {
  const limit = THEME_UPLOAD_MAX_BYTES + 64 * 1024;
  const raw = { parseAs: 'buffer' as const, bodyLimit: limit };
  app.addContentTypeParser(/^audio\//i, raw, (_req, body, done) => done(null, body));
  app.addContentTypeParser(['application/octet-stream', 'application/ogg', 'video/mp4', 'video/ogg', 'video/webm'], raw, (_req, body, done) => done(null, body));
  themeErrors(app);

  app.get<{ Params: { id: string } }>('/api/items/:id/theme', async (req, reply): Promise<ThemeInfo> => {
    const item = getItem(req.params.id);
    if (!item) throw notFound();
    const admin = wantsAdminInfo(req);
    reply.header('Cache-Control', admin ? 'private, no-cache' : 'private, max-age=60');
    if (!admin && !themeMusicEnabled()) return NO_THEME;
    return builtinInfo(item, admin);
  });

  app.get<{ Params: { id: string } }>('/api/items/:id/theme/audio', async (req, reply) => {
    const item = getItem(req.params.id);
    if (!item || !themeMusicEnabled()) throw notFound();
    const t = await builtinTheme(item);
    if (!t) throw notFound('Ingen temamusikk');
    if (!fs.existsSync(t.file)) {
      clearThemeCache();
      throw notFound('Ingen temamusikk');
    }
    const etag = `"t-${t.tag}"`;
    reply.header('Cache-Control', 'private, max-age=86400');
    reply.header('ETag', etag);
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return sendFileRange(req, reply, t.file, mimeForTheme(t.file));
  });

  // «Legg til temasang …»: rå lyd i kroppen (PUT) eller en direkte lenke (POST { url })
  const save = async (id: string, bytes: Buffer, ext: Parameters<typeof saveThemeFile>[4]) => {
    const b = builtinOwner(id);
    if (b.problem) throw new HttpError(409, b.problem);
    const saved = saveThemeFile(b.dir, b.owner.path ?? '?', b.kind, bytes, ext);
    clearThemeCache();
    return { ...(await builtinInfo(getItem(id)!, true)), saved: saved.file, backup: saved.backup, pending: false };
  };

  app.put<{ Params: { id: string } }>('/api/items/:id/theme', { bodyLimit: limit }, async (req) => {
    requireAdmin(req);
    const { bytes, ext } = await themeFromRequest(req.body);
    return save(req.params.id, bytes, ext);
  });

  app.post<{ Params: { id: string }; Body: { url?: unknown } }>('/api/items/:id/theme', async (req) => {
    requireAdmin(req);
    builtinOwner(req.params.id); // 404 før noe hentes
    const { bytes, ext } = await fetchThemeAudio(req.body?.url);
    return save(req.params.id, bytes, ext);
  });

  app.delete<{ Params: { id: string } }>('/api/items/:id/theme', async (req) => {
    requireAdmin(req);
    const b = builtinOwner(req.params.id);
    const shown = b.owner.path ?? '?';
    if (!rootThemeFiles(b.dir).length) {
      const t = await builtinTheme(getItem(req.params.id)!);
      if (t) throw new HttpError(409, notInFolder(b.kind, shown));
      throw notFound('Ingen temasang å fjerne');
    }
    if (b.problem) throw new HttpError(409, b.problem);
    const removed = removeThemeFiles(b.dir, shown, b.kind);
    clearThemeCache();
    return { ...(await builtinInfo(getItem(req.params.id)!, true)), removed, pending: false };
  });
}
