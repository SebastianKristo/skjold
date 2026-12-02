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
import { dvrSettings, setDvrHooks, type GuideProgram, type RecRow } from './dvr.js';
import { liveChannels, liveReady, programs } from './jellyfin.js';

type Dto = Record<string, any>;

const norm = (p: string) => p.replace(/\/+$/, '');

/** Biblioteket som har opptaksmappen; lages («Opptak», serier) hvis det mangler. */
export async function ensureRecordingsLibrary(folder = dvrSettings().folder): Promise<{ id: string; name: string } | null> {
  if (!liveReady()) return null;
  const vfs = await virtualFolders(true);
  const hit = vfs.find((v) => (v.Locations ?? []).some((l) => norm(l) === norm(folder)));
  if (hit) return { id: hit.ItemId, name: hit.Name };
  const v = await createLibrary('Opptak', 'shows', [folder]);
  return v ? { id: v.ItemId, name: v.Name } : null;
}

async function scanned(file: string) {
  if (!liveReady()) return;
  await ensureRecordingsLibrary().catch(() => null);
  await jf('POST', '/Library/Media/Updated', { body: { Updates: [{ Path: file, UpdateType: 'Created' }] } }).catch(() => undefined);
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

/** Programoversikten for en Skjold-kanal (Jellyfin-kanalen med samme nummer/navn). */
export async function guideFor(channelId: string, from: Date, to: Date): Promise<GuideProgram[] | null> {
  if (!liveReady()) return null;
  const ch = (await liveChannels()).find((c) => c.skjoldId === channelId);
  if (!ch) return null;
  const list = await programs({ from, to, channelIds: [ch.id] });
  return list
    .filter((p) => !p.placeholder)
    .map((p) => ({ id: p.id, title: p.title, episodeTitle: p.episodeTitle, overview: p.overview, start: p.start, end: p.end, isRepeat: p.isRepeat, imageUrl: p.imageUrl }));
}

export function installDvrHooks() {
  setDvrHooks({ scanned, findItem, saveSegments: saveCommercialSegments, image });
}
