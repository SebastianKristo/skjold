/**
 * Opptakene i Jellyfin: biblioteket «Opptak» (serier) peker på opptaksmappen, Jellyfin skanner nye filer
 * (`/Library/Media/Updated`), og reklamepausene lagres som Skjold-segmenter for elementet (jf_segments, kilde «comskip»).
 */
import { all, get, run, tx } from '../db.js';
import { jf, jfFetch } from '../engine/jellyfin/client.js';
import { createLibrary } from '../engine/jellyfin/admin.js';
import { virtualFolders } from '../engine/jellyfin/items.js';
import { newId, now } from '../util/misc.js';
import type { Break } from './commercials.js';
import { ALL_CHANNELS, recordingsFolder, setDvrHooks, type GuideProgram, type ProbedVariant, type RecRow } from './dvr.js';
import { upstreamMaster } from './direct.js';
import { parseMasterPlaylist, pickVariant, type RecQuality } from './m3u.js';
import type { ChannelRow } from './store.js';
import { liveChannels, liveReady, programs } from './jellyfin.js';

type Dto = Record<string, any>;

const norm = (p: string) => p.replace(/\/+$/, '');

/** Mappene til seriebibliotekene i Jellyfin (f.eks. /media/tv), så opptakene kan legges rett i Serier. */
export async function seriesLibraryFolders(): Promise<{ library: string; folder: string }[]> {
  if (!liveReady()) return [];
  const vfs = await virtualFolders().catch(() => []);
  return vfs
    .filter((v) => v.CollectionType === 'tvshows' && v.Name !== 'Opptak')
    .flatMap((v) => (v.Locations ?? []).map((folder) => ({ library: v.Name, folder: norm(folder) })));
}

/** Biblioteket som har opptaksmappen; lages («Opptak», serier) hvis det mangler. */
export async function ensureRecordingsLibrary(folder = recordingsFolder().folder): Promise<{ id: string; name: string } | null> {
  if (!liveReady()) return null;
  const vfs = await virtualFolders(true);
  const hit = vfs.find((v) => (v.Locations ?? []).some((l) => norm(l) === norm(folder)));
  if (hit) return { id: hit.ItemId, name: hit.Name };
  // «Opptak» finnes, men peker på en annen mappe (f.eks. reservemappen): legg til mappen der
  const named = vfs.find((v) => v.Name === 'Opptak');
  if (named) {
    const ok = await jf('POST', '/Library/VirtualFolders/Paths', { query: { refreshLibrary: false }, body: { Name: named.Name, PathInfo: { Path: folder } } })
      .then(() => true)
      .catch(() => false);
    if (ok) return { id: named.ItemId, name: named.Name };
  }
  const v = await createLibrary('Opptak', 'shows', [folder]);
  return v ? { id: v.ItemId, name: v.Name } : null;
}

async function scanned(file: string) {
  if (!liveReady()) return;
  await ensureRecordingsLibrary().catch(() => null);
  await jf('POST', '/Library/Media/Updated', { body: { Updates: [{ Path: file, UpdateType: 'Created' }] } }).catch(() => undefined);
}

/** Opptaket er komprimert på samme sti: Jellyfin leser filen på nytt (samme element, så reklamesegmentene gjelder fortsatt). */
async function replaced(file: string) {
  if (!liveReady()) return;
  await jf('POST', '/Library/Media/Updated', { body: { Updates: [{ Path: file, UpdateType: 'Modified' }] } }).catch(() => undefined);
}

async function findItem(file: string): Promise<string | null> {
  if (!liveReady()) return null;
  const lib = await ensureRecordingsLibrary().catch(() => null);
  if (!lib) return null;
  const r = await jf<{ Items: Dto[] }>('GET', '/Items', {
    query: { parentId: lib.id, recursive: true, includeItemTypes: 'Episode', fields: 'Path', limit: 2000, enableImages: false, enableUserData: false },
  });
  return r?.Items?.find((i) => i.Path && norm(String(i.Path)) === norm(file))?.Id ?? null;
}

/** Reklamepausene som Skjold-segmenter (en manuell overstyring i segmentredigereren røres ikke). */
export function saveCommercialSegments(itemId: string, breaks: Break[]) {
  if (get('SELECT item_id FROM jf_segment_overrides WHERE item_id = ?', itemId)) return;
  tx(() => {
    run(`DELETE FROM jf_segments WHERE item_id = ? AND type = 'commercial' AND source <> 'manual'`, itemId);
    for (const b of breaks) {
      run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)', itemId, newId(), 'commercial', b.start, b.end, now(), 'comskip');
    }
  });
}

export const commercialSegments = (itemId: string) => all<{ start: number; end: number }>(`SELECT start, "end" FROM jf_segments WHERE item_id = ? AND type = 'commercial' ORDER BY start`, itemId);

async function image(r: RecRow): Promise<Buffer | null> {
  const m = /^\/api\/livetv\/images\/([0-9a-f]{32})/i.exec(r.image_url ?? '');
  if (!m || !liveReady()) return null;
  const res = await jfFetch('GET', `/Items/${m[1]}/Images/Primary`, { query: { maxWidth: 1280, quality: 90, format: 'Jpg' }, timeoutMs: 30_000 });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** Programoversikten for en Skjold-kanal (Jellyfin-kanalen med samme nummer/navn), eller alle kanaler («*»). */
export async function guideFor(channelId: string, from: Date, to: Date): Promise<GuideProgram[] | null> {
  if (!liveReady()) return null;
  const chans = (await liveChannels()).filter((c) => c.skjoldId && (channelId === ALL_CHANNELS || c.skjoldId === channelId));
  if (!chans.length) return null;
  const skjold = new Map(chans.map((c) => [c.id, c.skjoldId]));
  const list = await programs({ from, to, channelIds: chans.map((c) => c.id) });
  return list
    .filter((p) => !p.placeholder)
    .map((p) => ({
      id: p.id, title: p.title, episodeTitle: p.episodeTitle, overview: p.overview, start: p.start, end: p.end, isRepeat: p.isRepeat, imageUrl: p.imageUrl,
      channelId: skjold.get(p.channelId) ?? null,
    }));
}

/** Varianten en opptakskvalitet gir i kanalens hovedliste (docs/DIREKTE-TV.md § Opptak › Kvalitet). */
export async function probeVariant(row: ChannelRow, quality: RecQuality): Promise<ProbedVariant | null> {
  const m = await upstreamMaster(row);
  const master = parseMasterPlaylist(m.text);
  if (!master.variants.length) return null;
  const pick = pickVariant(master, 6_000_000, quality);
  if (!pick) return null;
  const abs = (u: string) => new URL(u, m.url).toString();
  return { resolution: pick.variant.resolution, bandwidth: pick.variant.bandwidth, videoUrl: abs(pick.variant.uri), audioUrl: pick.audio?.uri ? abs(pick.audio.uri) : null };
}

export function installDvrHooks() {
  setDvrHooks({ scanned, replaced, findItem, saveSegments: saveCommercialSegments, image, probe: probeVariant });
}
