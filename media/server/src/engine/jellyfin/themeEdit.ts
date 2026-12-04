/**
 * «Legg til temasang …» med Jellyfin som motor (docs/API.md «Temamusikk»). Skjold lagrer sangen som `theme.<endelse>`
 * i mappen til serien eller filmen (themeFiles.ts), ber Jellyfin oppdatere elementet og venter kort til sangen dukker opp.
 *
 * Mappen finnes fra `Path` i Jellyfin: serien er selv en mappe, filmen ligger i mappen til filen. Ser Skjold ikke samme
 * sti (Jellyfin i en annen beholder), oversettes den fra bibliotekmappen slik delvis skanning gjør (localRootFor:
 * SKJOLD_PATH_MAP, Skjolds egne bibliotekmapper eller en mappe med samme navn). Finnes ikke mappen, eller er den
 * skrivebeskyttet, svarer Skjold 409 med en norsk forklaring.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ThemeAdminInfo, ThemeInfo } from '../../theme.js';
import { NO_THEME, themeAudioUrl, themeMusicEnabled } from '../../theme.js';
import {
  fetchThemeAudio, folderMissing, folderProblem, notInFolder, removeThemeFiles, rootThemeFiles, saveThemeFile, themeFromRequest, type ThemeExt, type ThemeOwnerWord,
} from '../../themeFiles.js';
import { noThemeReason } from '../../routes/theme.js';
import { isVideoFile } from '../../library/parser.js';
import { HttpError } from '../../util/misc.js';
import { on } from '../router.js';
import { jf } from './client.js';
import { getDto, virtualFolders } from './items.js';
import { localRootFor, normPath } from './partialScan.js';
import { forgetThemes, jellyfinTheme, type JfTheme } from './theme.js';

const isUnder = (p: string, root: string) => p === root || p.startsWith(root === '/' ? '/' : `${root}/`);

/** Stien til en fil eller mappe Jellyfin ser, slik Skjold ser den (null når Skjold ikke ser den). */
export async function localPathFor(jfPath: string): Promise<string | null> {
  if (fs.existsSync(jfPath)) return jfPath;
  const n = normPath(jfPath);
  const vfs = await virtualFolders().catch(() => []);
  for (const v of vfs) {
    for (const loc of v.Locations ?? []) {
      const root = normPath(loc);
      if (!isUnder(n, root)) continue;
      const local = localRootFor(root);
      if (!local) continue;
      const cand = path.join(local, n.slice(root.length));
      if (fs.existsSync(cand)) return cand;
    }
  }
  return null;
}

interface JfOwner {
  ownerId: string;
  ownerType: 'show' | 'movie';
  title: string;
  kind: ThemeOwnerWord;
  /** Mappen slik Jellyfin ser den (vises i feilmeldinger) */
  folder: string | null;
  /** Samme mappe sett fra Skjold */
  dir: string | null;
  problem: string | null;
}

/** Serien (for sesonger og episoder) eller filmen, og mappen dens. */
async function jfOwner(userId: string, id: string): Promise<JfOwner> {
  const d = await getDto(userId, id, { fresh: true });
  let o = d;
  if ((d.Type === 'Season' || d.Type === 'Episode') && d.SeriesId) o = await getDto(userId, d.SeriesId, { fresh: true });
  else if (d.Type !== 'Movie' && d.Type !== 'Series') throw new HttpError(404, 'Temasang kan bare legges til serier og filmer');
  const movie = o.Type === 'Movie';
  const kind: ThemeOwnerWord = movie ? 'filmen' : 'serien';
  const base = { ownerId: String(o.Id), ownerType: movie ? 'movie' : 'show', title: String(o.Name ?? ''), kind } as const;
  const p: string | null = typeof o.Path === 'string' && o.Path ? o.Path : null;
  if (!p) return { ...base, folder: null, dir: null, problem: `Jellyfin vet ikke hvor ${kind} ligger på disken.` };
  // Filmen: mappen filen ligger i (en DVD-/Blu-ray-mappe er selv mappen)
  const folder = movie && isVideoFile(p) ? path.posix.dirname(normPath(p)) : normPath(p);
  if (movie) {
    const roots = (await virtualFolders().catch(() => [])).flatMap((v) => (v.Locations ?? []).map(normPath));
    if (roots.includes(folder)) {
      return { ...base, folder, dir: null, problem: 'Filmen ligger rett i biblioteksmappen sammen med andre filmer. Legg den i en egen mappe først, så temasangen bare hører til denne filmen.' };
    }
  }
  const dir = await localPathFor(folder);
  return { ...base, folder, dir, problem: dir ? folderProblem(dir, kind, folder) : folderMissing(kind, folder) };
}

function adminInfo(o: JfOwner, available: boolean): ThemeAdminInfo {
  return {
    ownerId: o.ownerId,
    ownerType: o.ownerType,
    ownerTitle: o.title,
    folder: o.folder,
    file: rootThemeFiles(o.dir)[0] ?? null,
    canEdit: !o.problem,
    problem: o.problem,
    enabled: themeMusicEnabled(),
    reason: available ? null : noThemeReason(true),
  };
}

const toInfo = (t: JfTheme | null): ThemeInfo => (t ? { available: true, url: themeAudioUrl(t.ownerId, t.tag), title: t.title, ownerId: t.ownerId } : { ...NO_THEME });

/** Temainfo med admin-feltet (GET ?admin=1 og svaret etter lagring). */
export async function jellyfinThemeInfo(userId: string, id: string, admin: boolean, owner?: JfOwner): Promise<ThemeInfo> {
  const t = themeMusicEnabled() ? await jellyfinTheme(userId, id) : null;
  const info = toInfo(t);
  if (!admin) return info;
  const o = owner ?? (await jfOwner(userId, id).catch((e) => {
    if (e instanceof HttpError && e.message.startsWith('Temasang kan bare')) return null; // samlinger o.l.: ingen sang, ingen admin-felt
    throw e;
  }));
  if (o) info.admin = adminInfo(o, !!t);
  return info;
}

/** Hvor lenge Skjold venter på at Jellyfin ser endringen (testene korter det ned). */
export const themeRefreshTiming = { tries: 10, intervalMs: 700 };

/** Be Jellyfin se etter nye filer i mappen («Søk etter nye og oppdaterte filer»), og vent til `done` stemmer. */
async function refreshAndWait(userId: string, id: string, ownerId: string, done: (t: JfTheme | null) => boolean): Promise<boolean> {
  await jf('POST', `/Items/${ownerId}/Refresh`, {
    query: { metadataRefreshMode: 'Default', imageRefreshMode: 'Default', replaceAllMetadata: false, replaceAllImages: false },
  }).catch((e) => console.warn(`[temamusikk] Jellyfin ville ikke oppdatere elementet: ${e?.message ?? e}`));
  for (let i = 0; i < themeRefreshTiming.tries; i++) {
    forgetThemes();
    const t = await jellyfinTheme(userId, id).catch(() => null);
    if (done(t)) return true;
    await new Promise((r) => setTimeout(r, themeRefreshTiming.intervalMs));
  }
  forgetThemes();
  return false;
}

const named = (t: JfTheme | null, names: string[]) => !!t?.path && names.includes(path.posix.basename(normPath(t.path)).toLowerCase());

export function registerThemeEdit() {
  const save = async (userId: string, id: string, bytes: Buffer, ext: ThemeExt, o: JfOwner) => {
    const saved = saveThemeFile(o.dir, o.folder ?? '?', o.kind, bytes, ext);
    forgetThemes();
    const seen = await refreshAndWait(userId, id, o.ownerId, (t) => named(t, [saved.file]));
    const info = await jellyfinThemeInfo(userId, id, true, o);
    return { ...info, saved: saved.file, backup: saved.backup, pending: !seen };
  };

  const owner = async (userId: string, id: string) => {
    const o = await jfOwner(userId, id);
    if (o.problem) throw new HttpError(409, o.problem);
    return o;
  };

  on('PUT', '/api/items/:id/theme', async (req, _r, p) => {
    const { bytes, ext } = await themeFromRequest(req.body);
    return save(req.user.id, p.id!, bytes, ext, await owner(req.user.id, p.id!));
  }, { admin: true });

  on('POST', '/api/items/:id/theme', async (req, _r, p) => {
    const o = await owner(req.user.id, p.id!); // 404/409 før noe hentes
    const { bytes, ext } = await fetchThemeAudio((req.body as { url?: unknown } | undefined)?.url);
    return save(req.user.id, p.id!, bytes, ext, o);
  }, { admin: true });

  on('DELETE', '/api/items/:id/theme', async (req, _r, p) => {
    const o = await jfOwner(req.user.id, p.id!);
    const shown = o.folder ?? '?';
    const files = rootThemeFiles(o.dir);
    if (!files.length) {
      const t = await jellyfinTheme(req.user.id, p.id!).catch(() => null);
      if (t) throw new HttpError(409, o.problem ?? notInFolder(o.kind, shown));
      throw new HttpError(404, 'Ingen temasang å fjerne');
    }
    if (o.problem) throw new HttpError(409, o.problem);
    const removed = removeThemeFiles(o.dir, shown, o.kind);
    forgetThemes();
    const lower = removed.map((n) => n.toLowerCase());
    const seen = await refreshAndWait(req.user.id, p.id!, o.ownerId, (t) => !named(t, lower));
    const info = await jellyfinThemeInfo(req.user.id, p.id!, true, o);
    return { ...info, removed, pending: !seen };
  }, { admin: true });
}
