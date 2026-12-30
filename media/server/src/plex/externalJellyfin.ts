// En separat Jellyfin-server for den innebygde motoren. Bruk aldri motorens globale mål eller skjulte brukere her.
import { randomUUID } from 'node:crypto';
import { all, get, run, tx } from '../db.js';
import { authHeader } from '../engine/jellyfin/client.js';
import { engineActive } from '../engine/state.js';
import { refreshRowsFor } from '../libraryRows.js';
import { badRequest, HttpError } from '../util/misc.js';
import { emitWatchChange, onWatchChange } from '../watchEvents.js';
import { builtinItems, localState, saveLocal } from './builtin.js';
import { decide, sameState } from './decide.js';
import { buildJfIndex, jfItem, matchItem, type JfItem } from './match.js';
import type { WatchState } from './store.js';

type Server = { url: string; api_key: string };
type Link = Server & { user_id: string; remote_id: string; generation: string };
type Pair = { item_id: string; remote_id: string; local_state: string; remote_state: string };
const link = (user: string) => get<Link>('SELECT * FROM jf_sync_users WHERE user_id=?', user);
const valid = (l: Link) => !engineActive() && !!get('SELECT 1 FROM jf_sync_users WHERE generation=?', l.generation);

export function externalStatus() {
  return all(`SELECT user_id AS userId,url,name,last_sync AS lastSync,error,
    (SELECT count(*) FROM jf_sync_state s WHERE s.user_id=u.user_id) AS matched FROM jf_sync_users u`);
}

export function connection(body: { url?: string; key?: string }): Server {
  if (engineActive()) throw new HttpError(409, 'Velg Skjolds egen motor først.');
  try {
    const u = new URL(String(body.url));
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw Error();
    if (typeof body.key !== 'string' || !body.key.trim()) throw Error();
    return { url: u.href.replace(/\/+$/, ''), api_key: body.key.trim() };
  } catch {
    throw badRequest('Oppgi Jellyfin-adresse og API-nøkkel.');
  }
}

async function request(s: Server, path: string, query: Record<string, string> = {}, body?: unknown) {
  try {
    const r = await fetch(s.url + path + '?' + new URLSearchParams(query), {
      headers: { Authorization: authHeader(s.api_key), 'Content-Type': 'application/json' },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw Error();
    if (body) {
      await r.body?.cancel();
      return;
    }
    return (await r.json()) as any;
  } catch {
    throw new HttpError(502, 'Jellyfin svarte ikke som ventet. Kontroller adresse, nøkkel og tilgang.');
  }
}

export async function externalUsers(s: Server) {
  const rows = await request(s, '/Users');
  if (!Array.isArray(rows)) throw badRequest('Fant ingen Jellyfin-brukere.');
  return rows.filter((r) => r.Id && r.Name && !r.Policy?.IsDisabled).map((r) => ({ id: String(r.Id), name: String(r.Name) }));
}

export async function connectExternal(user: string, remote: string, server: Server) {
  const selected = (await externalUsers(server)).find((r) => r.id === remote);
  if (!selected || !get('SELECT 1 FROM users WHERE id=?', user)) throw badRequest('Velg gyldige profiler.');
  if (link(user) || get('SELECT 1 FROM jf_sync_users WHERE url=? AND remote_id=?', server.url, remote))
    throw badRequest('Profilen er allerede koblet. Koble fra først.');
  run(
    'INSERT INTO jf_sync_users(user_id,url,api_key,remote_id,name,generation) VALUES(?,?,?,?,?,?)',
    user,
    server.url,
    server.api_key,
    remote,
    selected.name,
    randomUUID(),
  );
  void syncExternal(user);
}

export function disconnectExternal(user: string) {
  run('DELETE FROM jf_sync_users WHERE user_id=?', user);
  recent.delete(user);
}

async function read(l: Link, ids?: string[], resume = false) {
  const items: JfItem[] = [];
  const limit = resume ? 30 : 500;
  for (let start = 0; valid(l); ) {
    const data = await request(l, resume ? '/UserItems/Resume' : '/Items', {
      userId: l.remote_id,
      recursive: 'true',
      fields: 'ProviderIds,Path',
      enableUserData: 'true',
      enableImages: 'false',
      startIndex: String(start),
      limit: String(limit),
      ...(resume ? { mediaTypes: 'Video' } : { includeItemTypes: 'Movie,Episode,Series' }),
      ...(ids ? { ids: ids.join(',') } : {}),
    });
    if (!Array.isArray(data?.Items)) throw Error();
    for (const raw of data.Items) {
      const it = jfItem(raw);
      if (it && (!ids || ids.includes(it.id))) items.push(it);
    }
    start += data.Items.length;
    if (resume || ids || !data.Items.length || start >= (data.TotalRecordCount ?? start)) break;
  }
  return items;
}

async function reconcile(l: Link, id: string, it: JfItem) {
  if (!it.state) return false;
  const user = l.user_id;
  const prev = get<Pair>('SELECT * FROM jf_sync_state WHERE user_id=? AND item_id=? AND remote_id=?', user, id, it.id);
  let remote = it.state;
  let local = localState(user, id);
  const d = decide({
    plex: remote,
    skjold: local,
    direction: 'both',
    plexSnap: prev ? JSON.parse(prev.remote_state) : null,
    skjoldSnap: prev ? JSON.parse(prev.local_state) : null,
  });
  if (d.action === 'none') return false;
  if (d.action === 'to-skjold') {
    saveLocal(user, id, remote);
    local = localState(user, id);
    emitWatchChange(user, id, 'jf-import');
  } else if (d.action === 'to-plex') {
    await request(
      l,
      '/UserItems/' + encodeURIComponent(it.id) + '/UserData',
      { userId: l.remote_id },
      {
        Played: local.played,
        PlaybackPositionTicks: local.posMs * 10_000,
        PlayCount: local.count,
        LastPlayedDate: local.at ? new Date(local.at).toISOString() : undefined,
      },
    );
    const after = (await read(l, [it.id]))[0]?.state;
    if (!after || !sameState(local, after)) throw Error();
    remote = after;
  }
  if (!valid(l)) return false;
  run('INSERT OR REPLACE INTO jf_sync_state VALUES(?,?,?,?,?)', user, id, it.id, JSON.stringify(local), JSON.stringify(remote));
  return d.action === 'to-skjold';
}

type Job = 'full' | 'home' | string[];
async function sync(l: Link, job: Job) {
  if (!valid(l)) return;
  const user = l.user_id;
  const pairs = new Map<string, string>();
  let items: JfItem[] = [];
  if (job === 'full') {
    items = await read(l);
    const index = buildJfIndex(builtinItems({ types: 'Movie,Episode,Series' }));
    const shows = new Map(items.filter((i) => i.kind === 'series').map((i) => [i.id, i.ids]));
    const seen = new Set<string>();
    for (const i of items) {
      if (i.kind === 'series' || !i.state) continue;
      const m = matchItem(
        {
          ratingKey: i.id,
          kind: i.kind,
          title: i.title,
          ids: i.ids,
          showKey: i.seriesId,
          season: i.season,
          episode: i.episode,
          files: i.path ? [i.path] : [],
          state: i.state,
        },
        index,
        shows,
      );
      if (m && !seen.has(m.id)) {
        pairs.set(i.id, m.id);
        seen.add(m.id);
      }
    }
  } else {
    if (job === 'home') items = await read(l, undefined, true);
    const rows =
      job === 'home'
        ? all<Pair>(
            `SELECT * FROM jf_sync_state WHERE user_id=? AND
        (remote_id IN (SELECT value FROM json_each(?)) OR item_id IN
        (SELECT item_id FROM user_data WHERE user_id=? AND position>0 ORDER BY last_played_at DESC LIMIT 30))`,
            user,
            JSON.stringify(items.map((i) => i.id)),
            user,
          )
        : all<Pair>(
            'SELECT * FROM jf_sync_state WHERE user_id=? AND item_id IN (SELECT value FROM json_each(?))',
            user,
            JSON.stringify(job),
          );
    for (const r of rows) pairs.set(r.remote_id, r.item_id);
    const missing = [...pairs.keys()].filter((id) => !items.some((i) => i.id === id && i.state));
    for (let i = 0; i < missing.length; i += 80) items.push(...(await read(l, missing.slice(i, i + 80))));
  }
  let touched = false,
    errors = 0;
  let batch = 0;
  for (const item of items) {
    if (++batch % 200 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    const id = pairs.get(item.id);
    if (!id || !item.state) continue;
    if (!valid(l)) return;
    try {
      if (await reconcile(l, id, item)) touched = true;
    } catch {
      if (++errors >= 3) break;
    }
  }
  if (touched) void refreshRowsFor('b:' + user + ':').catch(() => undefined);
  if (errors) throw Error();
  if (job === 'full' && valid(l)) {
    tx(() => {
      run(
        'DELETE FROM jf_sync_state WHERE user_id=? AND remote_id NOT IN (SELECT value FROM json_each(?))',
        user,
        JSON.stringify([...pairs.keys()]),
      );
      run('UPDATE jf_sync_users SET last_sync=?,error=NULL WHERE generation=?', new Date().toISOString(), l.generation);
    });
  }
}

const queues = new Map<string, Promise<void>>();
const recent = new Map<string, { until: number; running: Promise<void> }>();
export function syncExternal(user: string, job: Job = 'full'): Promise<void> {
  const l = !engineActive() && link(user);
  if (!l) return Promise.resolve();
  const last = recent.get(user);
  if (job === 'home' && last && last.until > Date.now()) return last.running;
  const task = (queues.get(user) ?? Promise.resolve())
    .then(() => sync(l, job))
    .catch(() => {
      run('UPDATE jf_sync_users SET error=? WHERE generation=?', 'Synk mislyktes. Kontroller tilkoblingen og prøv igjen.', l.generation);
    });
  queues.set(user, task);
  void task.then(() => {
    if (queues.get(user) === task) queues.delete(user);
  });
  if (job === 'home') recent.set(user, { until: Date.now() + 5000, running: task });
  return task;
}

let started = false;
export function startExternal() {
  if (started) return;
  started = true;
  const pending = new Map<string, Set<string>>();
  onWatchChange((user, id, reason) => {
    if (engineActive() || reason === 'jf-import' || !link(user)) return;
    const group = pending.get(user);
    if (group) {
      group.add(id);
      return;
    }
    const ids = new Set([id]);
    pending.set(user, ids);
    setTimeout(() => {
      pending.delete(user);
      void syncExternal(user, [...ids]);
    }, 1000).unref();
  });
  const tick = () => {
    if (!engineActive())
      for (const { user_id } of all('SELECT user_id FROM jf_sync_users')) if (!queues.has(user_id)) void syncExternal(user_id);
  };
  setTimeout(tick, 60_000).unref();
  setInterval(tick, 600_000).unref();
}
