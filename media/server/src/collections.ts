// Samlinger (docs/API.md «Samlinger»).
//  - Personlige samlinger eies av én Skjold-bruker og ligger her i Skjolds database. Elementene lagres med id-en klienten
//    ser (builtin-id eller Jellyfin-id), uten fremmednøkkel til `items`, så de virker med begge motorene.
//  - Serverens samlinger er Jellyfin-samlinger (BoxSet) og finnes bare med Jellyfin som motor. Alle kan se dem,
//    bare administratorer kan endre dem.
import { db, all, get, run, tx } from './db.js';
import { HttpError, badRequest, newId, notFound, now, pool } from './util/misc.js';
import { engineActive, engineState } from './engine/state.js';
import { getItem, summary as builtinSummary } from './items.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS user_collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS user_collections_user ON user_collections(user_id);
  CREATE TABLE IF NOT EXISTS user_collection_items (
    collection_id TEXT NOT NULL REFERENCES user_collections(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (collection_id, item_id)
  );
`);

type ItemSummary = Record<string, any> & { id: string; posterUrl: string | null; type: string; showId?: string | null };

export interface CollectionSummary {
  id: string;
  kind: 'personal' | 'server';
  name: string;
  description: string | null;
  count: number;
  /** Den første plakaten (samlingens egen for serverens samlinger, ellers første tittel med plakat). */
  posterUrl: string | null;
  /** Opptil fire plakater til mosaikken på flisen. */
  posters: string[];
  canEdit: boolean;
  updatedAt: string | null;
  /** Bare med `?itemId=`: om tittelen allerede er i samlingen. */
  contains?: boolean;
}

interface Row {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

db.exec(`CREATE TABLE IF NOT EXISTS shared_shelves (
 collection_id TEXT PRIMARY KEY REFERENCES user_collections(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS shelf_owner ON user_collections(user_id,name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS shelf_order ON user_collection_items(collection_id,position);`);

export function shareShelf(userId:string,id:string,share:boolean){
 const row=personalRow(id);
 if(!row || row.user_id!==userId)throw notFound();
 if(share)run('INSERT OR IGNORE INTO shared_shelves VALUES (?)',id);
 else run('DELETE FROM shared_shelves WHERE collection_id=?',id);
}

const MAX_ITEMS = 2000;
const NAME_MAX = 120;
const DESC_MAX = 2000;

const ensureEngine = () => {
  if (!engineState.ready) {
    throw new HttpError(503, engineState.error ? `Medie-motoren er ikke tilgjengelig: ${engineState.error}` : 'Medie-motoren starter – prøv igjen om litt');
  }
};

/** Plakat til mosaikken: episoder bruker seriens plakat (som MediaCard). */
const posterOf = (s: ItemSummary) => (s.type === 'episode' && s.showId ? `/api/images/items/${s.showId}/poster` : s.posterUrl);

// ───────────── Titlene (begge motorene)

/** ItemSummary for hver id brukeren kan se, i samme rekkefølge (ukjente og skjulte id-er utelates). */
export async function resolveItems(userId: string, ids: string[]): Promise<ItemSummary[]> {
  if (!ids.length) return [];
  if (!engineActive()) {
    return all<NonNullable<ReturnType<typeof getItem>>>(
      'SELECT i.* FROM json_each(?) j JOIN items i ON i.id=j.value ORDER BY j.key', JSON.stringify(ids),
    ).map((row) => builtinSummary(row, userId) as ItemSummary);
  }
  ensureEngine();
  const { queryItems } = await import('./engine/jellyfin/items.js');
  const { summary } = await import('./engine/jellyfin/map.js');
  const valid = ids.filter((id) => /^[0-9a-f]{32}$/i.test(id));
  const found = new Map<string, ItemSummary>();
  for (let i = 0; i < valid.length; i += 200) {
    const r = await queryItems(userId, { ids: valid.slice(i, i + 200) });
    for (const d of r.Items) found.set(String(d.Id), summary(d) as ItemSummary);
  }
  return ids.map((id) => found.get(id)).filter((s): s is ItemSummary => !!s);
}

// ───────────── Personlige samlinger

const personalRow = (id: string) => get<Row>('SELECT * FROM user_collections WHERE id = ?', id);
const itemIds = (id: string) => all<{ item_id: string }>('SELECT item_id FROM user_collection_items WHERE collection_id = ? ORDER BY position', id).map((r) => r.item_id);

function personalSummary(row: Row, ids: string[], resolved: Map<string, ItemSummary>, itemId?: string): CollectionSummary {
  const posters = ids
    .map((i) => resolved.get(i))
    .filter((s): s is ItemSummary => !!s)
    .map(posterOf)
    .filter((u): u is string => !!u)
    .slice(0, 4);
  return {
    id: row.id,
    kind: 'personal',
    name: row.name,
    description: row.description,
    count: ids.length,
    posterUrl: posters[0] ?? null,
    posters,
    canEdit: true,
    updatedAt: row.updated_at,
    ...(itemId ? { contains: ids.includes(itemId) } : {}),
  };
}

function cleanName(v: unknown): string {
  const name = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw badRequest('Samlingen må ha et navn');
  if (name.length > NAME_MAX) throw badRequest(`Navnet kan ha høyst ${NAME_MAX} tegn`);
  return name;
}
function cleanDescription(v: unknown): string | null {
  if (v == null) return null;
  const d = String(v).trim();
  if (d.length > DESC_MAX) throw badRequest(`Beskrivelsen kan ha høyst ${DESC_MAX} tegn`);
  return d || null;
}
function cleanIds(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return [...new Set(list.map((x) => String(x).trim()).filter(Boolean))];
}

/** Id-er brukeren faktisk kan se (en samling får aldri id-er fra en annen server eller skjulte biblioteker). */
async function visibleIds(userId: string, ids: string[]): Promise<string[]> {
  const ok = new Set((await resolveItems(userId, ids)).map((s) => s.id));
  return ids.filter((id) => ok.has(id));
}

function appendItems(collectionId: string, ids: string[]) {
  const have = new Set(itemIds(collectionId));
  const fresh = ids.filter((id) => !have.has(id));
  if (have.size + fresh.length > MAX_ITEMS) throw badRequest(`En samling kan ha høyst ${MAX_ITEMS} titler`);
  let pos = get<{ p: number | null }>('SELECT MAX(position) AS p FROM user_collection_items WHERE collection_id = ?', collectionId)?.p ?? -1;
  const t = now();
  for (const id of fresh) run('INSERT INTO user_collection_items (collection_id, item_id, position, added_at) VALUES (?, ?, ?, ?)', collectionId, id, ++pos, t);
  return fresh.length;
}

const touch = (id: string) => run('UPDATE user_collections SET updated_at = ? WHERE id = ?', now(), id);

// ───────────── Serverens samlinger (Jellyfin BoxSet)

async function jfApi() {
  ensureEngine();
  const [{ jf }, items, map, browse] = await Promise.all([
    import('./engine/jellyfin/client.js'),
    import('./engine/jellyfin/items.js'),
    import('./engine/jellyfin/map.js'),
    import('./engine/jellyfin/browse.js'),
  ]);
  return { jf, ...items, summary: map.summary, DETAIL_FIELDS: map.DETAIL_FIELDS, updateBody: browse.updateBody };
}

/** Titlene i en BoxSet for en bruker (ikke rekursivt: serier forblir serier). */
async function boxSetChildren(userId: string, id: string, limit?: number) {
  const j = await jfApi();
  const r = await j.queryItems(userId, { parentId: id, recursive: false, sortBy: 'ProductionYear,PremiereDate,SortName', sortOrder: 'Ascending', limit });
  return r.Items.map((d) => j.summary(d) as ItemSummary);
}

async function boxSet(userId: string, id: string) {
  if (!/^[0-9a-f]{32}$/i.test(id)) return null;
  const j = await jfApi();
  const d = await j.getDto(userId, id, { fields: ['Overview', 'ChildCount', 'DateLastMediaAdded'] }).catch(() => null);
  return d && d.Type === 'BoxSet' ? d : null;
}

function serverSummary(d: Record<string, any>, children: ItemSummary[], isAdmin: boolean, itemId?: string): CollectionSummary {
  const own = d.ImageTags?.Primary ? `/api/images/items/${d.Id}/poster` : null;
  const posters = children.map(posterOf).filter((u): u is string => !!u).slice(0, 4);
  return {
    id: d.Id,
    kind: 'server',
    name: d.Name ?? '',
    description: d.Overview || null,
    count: children.length || d.ChildCount || 0,
    posterUrl: own ?? posters[0] ?? null,
    posters: own ? [own] : posters,
    canEdit: isAdmin,
    updatedAt: d.DateLastMediaAdded ?? d.DateCreated ?? null,
    ...(itemId ? { contains: children.some((c) => c.id === itemId) } : {}),
  };
}

// ───────────── Operasjonene (routes/collections.ts)

export interface Viewer {
  id: string;
  isAdmin: boolean;
}

export async function listCollections(user: Viewer, itemId?: string) {
  const rows = all<Row>(`SELECT c.* FROM user_collections c WHERE c.user_id = ? OR
   (c.id IN (SELECT collection_id FROM shared_shelves) AND EXISTS (SELECT 1 FROM users WHERE id=? AND is_kid=0)
    AND EXISTS (SELECT 1 FROM users WHERE id=c.user_id AND active=1 AND is_kid=0)) ORDER BY name COLLATE NOCASE`, user.id,user.id);
  const idsBy = new Map(rows.map((r) => [r.id, [] as string[]]));
  for(let i=0;i<rows.length;i+=400){
    const keys=rows.slice(i,i+400).map(r=>r.id);
    for(const x of all<{collection_id:string;item_id:string}>(`SELECT collection_id,item_id FROM user_collection_items WHERE collection_id IN (SELECT value FROM json_each(?)) ORDER BY collection_id,position`,JSON.stringify(keys)))
      idsBy.get(x.collection_id)!.push(x.item_id);
  }
  // ett oppslag for mosaikkene til alle personlige samlinger (de første 8 id-ene i hver)
  const sample = [...new Set([...idsBy.values()].flatMap((ids) => ids.slice(0, 8)))];
  const resolved = new Map((await resolveItems(user.id, sample).catch(() => [])).map((s) => [s.id, s]));
  const personal = rows.map((r) => ({...personalSummary(r, idsBy.get(r.id)!, resolved, itemId),canEdit:r.user_id===user.id}));

  let server: CollectionSummary[] = [];
  const supported = engineActive();
  if (supported && engineState.ready) {
    try {
      const j = await jfApi();
      const r = await j.queryItems(user.id, { includeItemTypes: 'BoxSet', fields: 'Overview,ChildCount,DateCreated', sortBy: 'SortName', limit: 500 });
      // Avoid saturating Jellyfin with hundreds of simultaneous requests.
      await pool(r.Items, 6, async (d, i) => {
        const children = await boxSetChildren(user.id, d.Id, itemId ? 500 : 8).catch(() => []);
        server[i] = serverSummary(d, children, user.isAdmin, itemId);
      });
    } catch {
      server = [];
    }
  }
  return {
    collections: [...personal, ...server],
    server: {
      supported,
      canEdit: supported && user.isAdmin,
      ...(supported ? {} : { reason: 'Serverens samlinger krever Jellyfin som medie-motor' }),
    },
  };
}

export async function getCollection(user: Viewer, id: string) {
  const row = personalRow(id);
  if (row) {
    if (row.user_id !== user.id && !get(`SELECT 1 FROM shared_shelves s JOIN users viewer ON viewer.id=? JOIN users owner ON owner.id=?
      WHERE s.collection_id=? AND viewer.is_kid=0 AND owner.is_kid=0 AND owner.active=1`,user.id,row.user_id,row.id)) throw notFound('Samlingen finnes ikke');
    const ids = itemIds(row.id);
    const items = await resolveItems(user.id, ids);
    const resolved = new Map(items.map((s) => [s.id, s]));
    return { ...personalSummary(row, ids, resolved),canEdit:row.user_id===user.id, items };
  }
  if (!engineActive()) throw notFound('Samlingen finnes ikke');
  const d = await boxSet(user.id, id);
  if (!d) throw notFound('Samlingen finnes ikke');
  const items = await boxSetChildren(user.id, d.Id);
  return { ...serverSummary(d, items, user.isAdmin), items };
}

export async function createCollection(user: Viewer, body: { name?: unknown; description?: unknown; kind?: unknown; itemIds?: unknown }) {
  const name = cleanName(body.name);
  const description = cleanDescription(body.description);
  const ids = cleanIds(body.itemIds);
  if (body.kind === 'server') {
    if (!user.isAdmin) throw new HttpError(403, 'Bare administratorer kan lage samlinger for hele serveren');
    if (!engineActive()) throw new HttpError(409, 'Serverens samlinger krever Jellyfin som medie-motor');
    const j = await jfApi();
    const add = await visibleIds(user.id, ids);
    const created = await j.jf<{ Id: string }>('POST', '/Collections', { query: { name, ids: add, isLocked: true } });
    if (description) await renameServer(user, created.Id, { description }).catch(() => undefined);
    return getCollection(user, created.Id);
  }
  if (body.kind != null && body.kind !== 'personal') throw badRequest('kind må være personal eller server');
  const id = newId();
  const add = await visibleIds(user.id, ids);
  tx(() => {
    const t = now();
    run('INSERT INTO user_collections (id, user_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, user.id, name, description, t, t);
    appendItems(id, add);
  });
  return getCollection(user, id);
}

async function renameServer(user: Viewer, id: string, patch: { name?: string; description?: string | null }) {
  const j = await jfApi();
  const d = await j.getDto(user.id, id, { fresh: true, fields: j.DETAIL_FIELDS });
  if (d.Type !== 'BoxSet') throw notFound('Samlingen finnes ikke');
  const body = j.updateBody(d);
  if (patch.name !== undefined) body.Name = patch.name;
  if (patch.description !== undefined) body.Overview = patch.description;
  // lås feltene så Jellyfin ikke gir det gamle navnet tilbake ved neste oppdatering
  body.LockedFields = [...new Set([...(d.LockedFields ?? []), ...(patch.name !== undefined ? ['Name'] : []), ...(patch.description !== undefined ? ['Overview'] : [])])];
  await j.jf('POST', `/Items/${d.Id}`, { body });
  j.forgetItem(d.Id);
}

/** Brukerens egen samling, eller en av serverens samlinger brukeren kan endre (administrator). */
async function editable(user: Viewer, id: string): Promise<{ kind: 'personal'; row: Row } | { kind: 'server'; id: string }> {
  const row = personalRow(id);
  if (row) {
    if (row.user_id !== user.id) throw notFound('Samlingen finnes ikke');
    return { kind: 'personal', row };
  }
  if (!engineActive()) throw notFound('Samlingen finnes ikke');
  const d = await boxSet(user.id, id);
  if (!d) throw notFound('Samlingen finnes ikke');
  if (!user.isAdmin) throw new HttpError(403, 'Bare administratorer kan endre serverens samlinger');
  return { kind: 'server', id: d.Id };
}

export async function updateCollection(user: Viewer, id: string, body: { name?: unknown; description?: unknown }) {
  const c = await editable(user, id);
  const name = body.name !== undefined ? cleanName(body.name) : undefined;
  const description = body.description !== undefined ? cleanDescription(body.description) : undefined;
  if (c.kind === 'personal') {
    if (name !== undefined) run('UPDATE user_collections SET name = ? WHERE id = ?', name, c.row.id);
    if (description !== undefined) run('UPDATE user_collections SET description = ? WHERE id = ?', description, c.row.id);
    touch(c.row.id);
  } else {
    await renameServer(user, c.id, { name, description });
  }
  return getCollection(user, id);
}

export async function deleteCollection(user: Viewer, id: string) {
  const c = await editable(user, id);
  if (c.kind === 'personal') run('DELETE FROM user_collections WHERE id = ?', c.row.id);
  else {
    const j = await jfApi();
    await j.jf('DELETE', `/Items/${c.id}`);
    j.forgetItem(c.id);
  }
  return { ok: true };
}

export async function addItems(user: Viewer, id: string, rawIds: unknown) {
  const c = await editable(user, id);
  const ids = cleanIds(rawIds);
  if (!ids.length) throw badRequest('itemIds mangler');
  const add = await visibleIds(user.id, ids);
  if (!add.length) throw notFound('Fant ingen av titlene');
  if (c.kind === 'personal') {
    tx(() => appendItems(c.row.id, add));
    touch(c.row.id);
  } else {
    const j = await jfApi();
    await j.jf('POST', `/Collections/${c.id}/Items`, { query: { ids: add } });
    j.forgetItem(c.id);
  }
  return getCollection(user, id);
}

export async function removeItems(user: Viewer, id: string, rawIds: unknown) {
  const c = await editable(user, id);
  const ids = cleanIds(rawIds);
  if (!ids.length) throw badRequest('itemIds mangler');
  if (c.kind === 'personal') {
    tx(() => {
      for (const i of ids) run('DELETE FROM user_collection_items WHERE collection_id = ? AND item_id = ?', c.row.id, i);
    });
    touch(c.row.id);
  } else {
    const j = await jfApi();
    await j.jf('DELETE', `/Collections/${c.id}/Items`, { query: { ids } });
    j.forgetItem(c.id);
  }
  return getCollection(user, id);
}

/** Ny rekkefølge (bare personlige): id-ene som sendes først, i den rekkefølgen; resten beholder sin etter dem. */
export async function reorderItems(user: Viewer, id: string, rawIds: unknown) {
  const c = await editable(user, id);
  if (c.kind !== 'personal') throw new HttpError(409, 'Rekkefølgen i serverens samlinger styres av Jellyfin');
  const current = itemIds(c.row.id);
  const have = new Set(current);
  const first = cleanIds(rawIds).filter((i) => have.has(i));
  const order = [...first, ...current.filter((i) => !first.includes(i))];
  tx(() => order.forEach((i, pos) => run('UPDATE user_collection_items SET position = ? WHERE collection_id = ? AND item_id = ?', pos, c.row.id, i)));
  touch(c.row.id);
  return getCollection(user, id);
}
