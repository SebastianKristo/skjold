/**
 * Toveis synk av visningsstatus mellom Plex og Skjold Media (docs/PLEX-SYNK.md).
 *
 * Jellyfin (motoren) eier visningsstatusen i Skjold: hver Skjold-bruker har en skjult Jellyfin-bruker (users.ts).
 * For hver Skjold-bruker som er koblet til en Plex-bruker sammenlignes sett / ikke sett, fremdrift, sist sett og antall
 * visninger for alle elementer som er matchet (plex_links), og det som har endret seg sendes til den andre siden.
 *
 * Kjøring: full synk første gang (og hver 6. time, for å fange «ikke sett» i Plex), ellers inkrementelt hvert 10. minutt
 * (bare det som er endret siden sist: Plex `lastViewedAt>>=`, Jellyfin `minDateLastSavedForUser`), pluss med en gang
 * når en avspilling stopper eller noen markerer sett/ikke sett i Skjold (watchEvents.ts), og når Plex sender en webhook.
 */
import { getSettings } from '../settings.js';
import { all, get, run, tx } from '../db.js';
import { engineActive } from '../engine/state.js';
import { getTarget, jf } from '../engine/jellyfin/client.js';
import { jfUser } from '../engine/jellyfin/users.js';
import { forgetItem } from '../engine/jellyfin/items.js';
import { refreshRowsFor } from '../libraryRows.js';
import { onWatchChange } from '../watchEvents.js';
import { homeClientId, pms, PlexError, resources, switchHomeUser } from './client.js';
import { buildJfIndex, jfItem, jfState, matchItem, plexItem, plexState, type JfItem, type PlexItem, type ProviderIds } from './match.js';
import { decide, describe, type Direction } from './decide.js';
import {
  addLog, linkByKey, linkedUser, linkedUsers, linksByJf, saveLink, saveSnapshot, setUserTokens, snapshot, type LinkRow, type PlexUserRow, type WatchState,
} from './store.js';

export const INTERVAL_MS = 10 * 60_000;
export const FULL_EVERY_MS = 6 * 3600_000;
/** Inkrementell synk ser litt bakover, så ingenting faller mellom to kjøringer. */
const MARGIN_MS = 15 * 60_000;
const PAGE = 1000;

export interface RunStats {
  kind: 'full' | 'incremental' | 'item';
  matched: number;
  total: number;
  toPlex: number;
  toSkjold: number;
  errors: number;
  /** Elementer gått gjennom så langt (fremdriftslinjen) */
  done: number;
}

export interface SyncStatus {
  running: boolean;
  kind: RunStats['kind'] | null;
  phase: string | null;
  progress: RunStats | null;
  startedAt: string | null;
  lastRun: (RunStats & { at: string; finishedAt: string; error: string | null }) | null;
  nextRunAt: string | null;
}

const status: SyncStatus = { running: false, kind: null, phase: null, progress: null, startedAt: null, lastRun: null, nextRunAt: null };

function loadLastRun() {
  if (status.lastRun) return;
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'plexLastRun');
  if (row) {
    try {
      status.lastRun = JSON.parse(row.value);
    } catch {
      /* ignore */
    }
  }
}
function saveLastRun(r: NonNullable<SyncStatus['lastRun']>) {
  status.lastRun = r;
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'plexLastRun', JSON.stringify(r));
}

export function syncStatus(): SyncStatus {
  loadLastRun();
  return { ...status, progress: status.progress ? { ...status.progress } : null };
}

// ---------- oppsett ----------

export function plexBase(): string {
  return getSettings().plexUrl.replace(/\/+$/, '');
}
export const plexConfigured = () => !!getSettings().plexUrl && !!getSettings().plexToken;

/** Tokenet en koblet bruker leser og skriver Plex med. */
export function tokenFor(u: PlexUserRow): string {
  return (!u.is_main && u.server_token) || getSettings().plexToken;
}

function assertReady() {
  if (!plexConfigured()) throw new PlexError('Plex er ikke koblet til ennå – legg inn adressen og logg inn med Plex', 409);
  if (!engineActive() || !getTarget()) throw new PlexError('Plex-synk krever Jellyfin-motoren (Innstillinger › Metadata og plugins › Motor)', 409);
}

// ---------- Plex: lesing ----------

interface Section {
  key: string;
  type: 'movie' | 'show';
  title: string;
}

export async function plexSections(token: string): Promise<Section[]> {
  const r = await pms<any>(plexBase(), 'GET', '/library/sections', { token });
  return (r?.MediaContainer?.Directory ?? [])
    .filter((d: any) => d.type === 'movie' || d.type === 'show')
    .map((d: any) => ({ key: String(d.key), type: d.type, title: String(d.title ?? '') }));
}

async function pagedPlex(token: string, path: string, query: Record<string, string | number>, rawQuery?: string): Promise<any[]> {
  const out: any[] = [];
  for (let start = 0; ; start += PAGE) {
    const r = await pms<any>(plexBase(), 'GET', path, {
      token,
      query: { ...query, 'X-Plex-Container-Start': start, 'X-Plex-Container-Size': PAGE },
      rawQuery,
      timeoutMs: 120_000,
    });
    const mc = r?.MediaContainer ?? {};
    const list = mc.Metadata ?? [];
    out.push(...list);
    const total = Number(mc.totalSize ?? mc.size ?? list.length);
    if (list.length < PAGE || out.length >= total) break;
  }
  return out;
}

/** Filmer og episoder i Plex for brukeren (med tokenet hans). `sinceMs` gir bare det som er sett etter tidspunktet. */
export async function listPlex(token: string, sections: Section[], sinceMs?: number): Promise<PlexItem[]> {
  const raw = sinceMs ? `lastViewedAt>>=${Math.floor(sinceMs / 1000)}` : undefined;
  const out: PlexItem[] = [];
  for (const s of sections) {
    const list = await pagedPlex(token, `/library/sections/${s.key}/all`, { type: s.type === 'movie' ? 1 : 4, includeGuids: 1 }, raw);
    for (const m of list) {
      const it = plexItem(m);
      if (it) out.push(it);
    }
  }
  return out;
}

/** Seriene i Plex med ID-ene (for episoder som ikke har egne ID-er). */
async function plexShowIds(token: string, sections: Section[]): Promise<Map<string, ProviderIds>> {
  const out = new Map<string, ProviderIds>();
  for (const s of sections.filter((x) => x.type === 'show')) {
    for (const m of await pagedPlex(token, `/library/sections/${s.key}/all`, { type: 2, includeGuids: 1 })) {
      const ids: ProviderIds = {};
      for (const g of m.Guid ?? []) {
        const x = /^(imdb|tmdb|tvdb):\/\/(.+)$/.exec(String(g.id ?? ''));
        if (x) ids[x[1] as keyof ProviderIds] ??= x[2];
      }
      const legacy = /^com\.plexapp\.agents\.(thetvdb|themoviedb|imdb)(?:\.\w+)?:\/\/([^?/]+)/.exec(String(m.guid ?? ''));
      if (legacy) ids[legacy[1] === 'thetvdb' ? 'tvdb' : legacy[1] === 'themoviedb' ? 'tmdb' : 'imdb'] ??= legacy[2];
      out.set(String(m.ratingKey), ids);
    }
  }
  return out;
}

/** Plex-tilstanden for noen ratingKeys (Plex tar en kommaliste: /library/metadata/1,2,3). */
async function plexStates(token: string, keys: string[]): Promise<Map<string, WatchState>> {
  const out = new Map<string, WatchState>();
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const r = await pms<any>(plexBase(), 'GET', `/library/metadata/${chunk.map(encodeURIComponent).join(',')}`, { token }).catch((e) => {
      if (e instanceof PlexError && e.plexStatus === 404) return null;
      throw e;
    });
    for (const m of r?.MediaContainer?.Metadata ?? []) out.set(String(m.ratingKey), plexState(m));
  }
  return out;
}

// ---------- Jellyfin: lesing ----------

async function listJf(opts: { userId?: string; types: string; sinceMs?: number; ids?: string[] }): Promise<JfItem[]> {
  const out: JfItem[] = [];
  const jfUid = opts.userId ? await jfUser(opts.userId) : undefined;
  for (let start = 0; ; start += 5000) {
    const r = await jf<{ Items: any[]; TotalRecordCount?: number }>('GET', '/Items', {
      query: {
        userId: jfUid,
        recursive: true,
        includeItemTypes: opts.types,
        fields: 'ProviderIds,Path',
        enableImages: false,
        enableUserData: !!jfUid,
        minDateLastSavedForUser: opts.sinceMs ? new Date(opts.sinceMs).toISOString() : undefined,
        ids: opts.ids?.join(','),
        startIndex: start,
        limit: 5000,
      },
      timeoutMs: 300_000,
    });
    for (const d of r.Items ?? []) {
      const it = jfItem(d);
      if (it) out.push(it);
    }
    if ((r.Items ?? []).length < 5000 || opts.ids) break;
  }
  return out;
}

async function jfStates(userId: string, ids: string[]): Promise<Map<string, WatchState>> {
  const out = new Map<string, WatchState>();
  for (let i = 0; i < ids.length; i += 100) {
    for (const it of await listJf({ userId, types: 'Movie,Episode', ids: ids.slice(i, i + 100) })) if (it.state) out.set(it.id, it.state);
  }
  return out;
}

// ---------- matching ----------

/** Match Plex-elementene mot Jellyfin og lagre koblingene. Gir antall matchet. */
export async function matchAll(plex: PlexItem[], shows: Map<string, ProviderIds>, jfIndexItems?: JfItem[]): Promise<number> {
  const items = jfIndexItems ?? (await listJf({ types: 'Movie,Episode,Series' }));
  const ix = buildJfIndex(items);
  let matched = 0;
  tx(() => {
    for (const p of plex) {
      const m = matchItem(p, ix, shows);
      if (!m) {
        run('DELETE FROM plex_links WHERE rating_key = ?', p.ratingKey);
        continue;
      }
      matched++;
      saveLink({ rating_key: p.ratingKey, jf_id: m.id, kind: p.kind, title: p.title, matched_by: m.by });
    }
  });
  return matched;
}

// ---------- skriving ----------

const IDENT = 'com.plexapp.plugins.library';

async function writePlex(token: string, key: string, target: WatchState, before: WatchState, rewatch: boolean) {
  const base = plexBase();
  const q = { key, identifier: IDENT };
  if (target.played && (!before.played || rewatch)) await pms(base, 'GET', '/:/scrobble', { token, query: q });
  else if (!target.played && before.played) await pms(base, 'GET', '/:/unscrobble', { token, query: q });
  else if (!target.played && target.posMs <= 10_000 && before.posMs > 10_000) await pms(base, 'GET', '/:/unscrobble', { token, query: q });
  if (target.posMs > 10_000 && (Math.abs(target.posMs - before.posMs) > 10_000 || (!target.played && before.played))) {
    await pms(base, 'GET', '/:/progress', { token, query: { ...q, time: Math.round(target.posMs), state: 'stopped' } });
  }
}

async function writeJf(userId: string, jfId: string, target: WatchState, before: WatchState) {
  const uid = await jfUser(userId);
  await jf('POST', `/UserItems/${jfId}/UserData`, {
    query: { userId: uid },
    body: {
      Played: target.played,
      PlaybackPositionTicks: Math.round(target.posMs) * 10_000,
      PlayCount: target.played ? Math.max(target.count, before.count, 1) : target.count,
      LastPlayedDate: target.at ? new Date(target.at).toISOString() : undefined,
    },
  });
  forgetItem(jfId);
}

// ---------- ett par ----------

interface PairCtx {
  user: PlexUserRow;
  token: string;
  direction: Direction;
  stats: RunStats;
  touchedSkjold: { v: boolean };
}

async function processPair(ctx: PairCtx, link: LinkRow, plex: WatchState | undefined, skjold: WatchState | undefined) {
  if (!plex || !skjold) return;
  const { user } = ctx;
  const d = decide({
    plex, skjold, plexSnap: snapshot(user.user_id, link.rating_key, 'plex'), skjoldSnap: snapshot(user.user_id, link.rating_key, 'skjold'), direction: ctx.direction,
  });
  if (d.action === 'none' || d.action === 'skip') return;
  if (d.action === 'record') {
    saveSnapshot(user.user_id, link.rating_key, 'plex', plex);
    saveSnapshot(user.user_id, link.rating_key, 'skjold', skjold);
    return;
  }
  try {
    if (d.action === 'to-plex') {
      await writePlex(ctx.token, link.rating_key, d.target, plex, d.rewatch);
      const after = (await plexStates(ctx.token, [link.rating_key])).get(link.rating_key) ?? { ...d.target, at: Date.now() };
      saveSnapshot(user.user_id, link.rating_key, 'plex', after);
      saveSnapshot(user.user_id, link.rating_key, 'skjold', skjold);
      ctx.stats.toPlex++;
      addLog({ userId: user.user_id, title: link.title, change: describe(d.target, plex, d.rewatch), direction: 'to-plex' });
    } else {
      await writeJf(user.user_id, link.jf_id, d.target, skjold);
      const after = (await jfStates(user.user_id, [link.jf_id])).get(link.jf_id) ?? d.target;
      saveSnapshot(user.user_id, link.rating_key, 'skjold', after);
      saveSnapshot(user.user_id, link.rating_key, 'plex', plex);
      ctx.stats.toSkjold++;
      ctx.touchedSkjold.v = true;
      addLog({ userId: user.user_id, title: link.title, change: describe(d.target, skjold, d.rewatch), direction: 'from-plex' });
    }
  } catch (e: any) {
    ctx.stats.errors++;
    // Feil på ett element stopper ikke resten; én linje per element i loggen holder
    addLog({ userId: user.user_id, title: link.title, change: friendly(e), direction: 'error' });
  }
}

export function friendly(e: any): string {
  if (e instanceof PlexError) return e.message;
  const m = String(e?.message ?? e);
  if (/Jellyfin/i.test(m)) return m;
  return `Uventet feil: ${m}`.slice(0, 300);
}

// ---------- kjøringer per bruker ----------

/** Én bruker av gangen (webhook, avspilling og den faste kjøringen kan treffe samtidig). */
const userLocks = new Map<string, Promise<unknown>>();
function locked<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userLocks.get(userId) ?? Promise.resolve();
  const p = prev.then(fn, fn);
  userLocks.set(userId, p.catch(() => undefined));
  return p;
}

const ctxFor = (user: PlexUserRow, stats: RunStats): PairCtx => ({
  user, token: tokenFor(user), direction: getSettings().plexDirection, stats, touchedSkjold: { v: false },
});

function finishUser(ctx: PairCtx, full: boolean, startedMs: number) {
  const at = new Date(startedMs).toISOString();
  if (full) run('UPDATE plex_users SET last_sync_at = ?, last_full_at = ? WHERE user_id = ?', at, at, ctx.user.user_id);
  else run('UPDATE plex_users SET last_sync_at = ? WHERE user_id = ?', at, ctx.user.user_id);
  if (ctx.touchedSkjold.v) void refreshRowsFor(`j:${ctx.user.user_id}:`).catch(() => undefined);
}

/** Full synk for én bruker. `index` (Plex-elementene til hovedkontoen) gjenbrukes til matchingen. */
async function fullUser(user: PlexUserRow, stats: RunStats, opts: { rematch: boolean }) {
  return locked(user.user_id, async () => {
    const startedMs = Date.now();
    const ctx = ctxFor(user, stats);
    status.phase = 'Henter fra Plex …';
    const sections = await plexSections(ctx.token);
    const plex = await listPlex(ctx.token, sections);
    status.phase = 'Henter fra Skjold …';
    const jfAll = await listJf({ userId: user.user_id, types: 'Movie,Episode' });
    if (opts.rematch) {
      status.phase = 'Matcher …';
      const shows = await plexShowIds(ctx.token, sections);
      const series = await listJf({ types: 'Series' });
      stats.total = plex.length;
      stats.matched = await matchAll(plex, shows, [...jfAll, ...series]);
      // Elementer som er borte fra Plex (bare hovedkontoen ser hele biblioteket; en Plex Home-bruker kan ha begrenset tilgang)
      const keep = new Set(plex.map((p) => p.ratingKey));
      const stale = user.is_main ? all<{ rating_key: string }>('SELECT rating_key FROM plex_links').filter((l) => !keep.has(l.rating_key)) : [];
      tx(() => {
        for (const l of stale) {
          run('DELETE FROM plex_links WHERE rating_key = ?', l.rating_key);
          run('DELETE FROM plex_state WHERE rating_key = ?', l.rating_key);
        }
      });
    } else if (!stats.total) {
      stats.total = plex.length;
      stats.matched = plex.filter((p) => linkByKey(p.ratingKey)).length;
    }
    const jfById = new Map(jfAll.map((j) => [j.id, j.state]));
    status.phase = 'Synker …';
    let i = 0;
    for (const p of plex) {
      const link = linkByKey(p.ratingKey);
      if (link) await processPair(ctx, link, p.state, jfById.get(link.jf_id));
      stats.done++;
      if (++i % 200 === 0) status.phase = `Synker … (${i} av ${plex.length})`;
    }
    finishUser(ctx, true, startedMs);
  });
}

/** Inkrementell synk: bare det som er sett/endret siden forrige kjøring på hver side. */
async function incrementalUser(user: PlexUserRow, stats: RunStats) {
  return locked(user.user_id, async () => {
    const startedMs = Date.now();
    const ctx = ctxFor(user, stats);
    const since = Math.max(0, Date.parse(user.last_sync_at ?? '') - MARGIN_MS) || 0;
    const sections = await plexSections(ctx.token);
    const plexDelta = await listPlex(ctx.token, sections, since || undefined);
    const jfDelta = await listJf({ userId: user.user_id, types: 'Movie,Episode', sinceMs: since || undefined });
    // Nye Plex-elementer uten kobling (nylig lagt til) matches nå
    const unlinked = plexDelta.filter((p) => !linkByKey(p.ratingKey));
    if (unlinked.length) {
      const shows = unlinked.some((p) => p.kind === 'episode') ? await plexShowIds(ctx.token, sections) : new Map();
      await matchAll(unlinked, shows);
    }
    const plexMap = new Map(plexDelta.map((p) => [p.ratingKey, p.state]));
    const jfMap = new Map(jfDelta.map((j) => [j.id, j.state]));
    const pairs = new Map<string, LinkRow>();
    for (const p of plexDelta) {
      const l = linkByKey(p.ratingKey);
      if (l) pairs.set(l.rating_key, l);
    }
    for (const j of jfDelta) for (const l of linksByJf(j.id)) pairs.set(l.rating_key, l);
    const links = [...pairs.values()];
    const missingPlex = links.filter((l) => !plexMap.has(l.rating_key)).map((l) => l.rating_key);
    const missingJf = links.filter((l) => !jfMap.has(l.jf_id)).map((l) => l.jf_id);
    for (const [k, v] of await plexStates(ctx.token, missingPlex)) plexMap.set(k, v);
    for (const [k, v] of await jfStates(user.user_id, missingJf)) jfMap.set(k, v);
    stats.total += links.length;
    stats.matched += links.length;
    for (const l of links) {
      await processPair(ctx, l, plexMap.get(l.rating_key), jfMap.get(l.jf_id) ?? undefined);
      stats.done++;
    }
    finishUser(ctx, false, startedMs);
  });
}

/**
 * Nytt server-token for en Plex Home-bruker: fra ressurslisten med brukerens eget plex.tv-token, eller ved å bytte til
 * brukeren på nytt med hovedkontoen (går bare uten PIN). Kaster en norsk feil som sier hva brukeren må gjøre.
 */
async function renewHomeToken(u: PlexUserRow): Promise<PlexUserRow> {
  const s = getSettings();
  const machine = s.plexServer?.machineId;
  const client = u.plex_uuid ? homeClientId(u.plex_uuid) : undefined;
  const fromResources = async (userToken: string) => {
    const own = (await resources(userToken, client)).find((r) => r.clientIdentifier === machine);
    return own?.accessToken ?? null;
  };
  let serverToken: string | null = null;
  let userToken: string | null = null;
  if (u.user_token) serverToken = await fromResources(u.user_token).catch(() => null);
  if (!serverToken && u.plex_uuid && s.plexToken) {
    userToken = await switchHomeUser(s.plexToken, u.plex_uuid).catch(() => null);
    if (userToken) serverToken = (await fromResources(userToken).catch(() => null)) ?? userToken;
  }
  if (!serverToken) {
    throw new PlexError(
      `Plex avviste tokenet til «${u.plex_title}». Velg Plex-brukeren på nytt under Brukere (med PIN-koden hvis brukeren har det)`,
      401,
      401,
    );
  }
  setUserTokens(u.user_id, serverToken, userToken);
  addLog({ userId: u.user_id, title: u.plex_title, change: 'nytt token fra Plex', direction: 'from-plex' });
  return { ...u, server_token: serverToken, user_token: userToken ?? u.user_token };
}

// ---------- hele kjøringer ----------

let current: Promise<RunStats> | null = null;

/**
 * Synk alle koblede brukere. `full` tvinger full synk (og ny matching); ellers får brukere som aldri er synket
 * (eller ikke på 6 timer) full synk og resten inkrementell.
 */
export function syncNow(opts: { full?: boolean } = {}): Promise<RunStats> {
  if (current) return current;
  current = (async () => {
    const users = linkedUsers();
    const anyFull = opts.full || users.some((u) => !u.last_full_at || Date.now() - Date.parse(u.last_full_at) > FULL_EVERY_MS);
    const stats: RunStats = { kind: anyFull ? 'full' : 'incremental', matched: 0, total: 0, toPlex: 0, toSkjold: 0, errors: 0, done: 0 };
    Object.assign(status, { running: true, kind: stats.kind, phase: 'Starter …', progress: stats, startedAt: new Date().toISOString() });
    let error: string | null = null;
    try {
      assertReady();
      if (!users.length) throw new PlexError('Ingen Skjold-brukere er koblet til en Plex-bruker ennå', 409);
      let rematched = false;
      for (const u of users) {
        const full = opts.full || !u.last_full_at || Date.now() - Date.parse(u.last_full_at) > FULL_EVERY_MS;
        const once = (row: PlexUserRow) => (full ? fullUser(row, stats, { rematch: !rematched }).then(() => (rematched = true)) : incrementalUser(row, stats));
        try {
          try {
            await once(u);
          } catch (e) {
            // Plex avviste tokenet til en Plex Home-bruker: forny det og prøv én gang til
            if (!(e instanceof PlexError && e.plexStatus === 401) || u.is_main) throw e;
            await once(await renewHomeToken(u));
          }
        } catch (e: any) {
          error = friendly(e);
          addLog({ userId: u.user_id, title: u.plex_title, change: error, direction: 'error' });
          // Hovedkontoen avvist eller serveren nede: de andre brukerne får samme feil. En Home-bruker stopper ikke resten.
          if (e instanceof PlexError && ((e.plexStatus === 401 && u.is_main) || e.status === 502)) break;
        }
      }
    } catch (e: any) {
      error = friendly(e);
      addLog({ userId: null, title: 'Plex-synk', change: error, direction: 'error' });
    } finally {
      saveLastRun({ ...stats, at: status.startedAt!, finishedAt: new Date().toISOString(), error });
      Object.assign(status, { running: false, kind: null, phase: null, progress: null });
      current = null;
    }
    return stats;
  })();
  return current;
}

/** Synk ett Skjold-element for én bruker (avspilling stoppet, markert som sett/ikke sett). */
export async function syncSkjoldItem(userId: string, jfId: string): Promise<RunStats | null> {
  const user = linkedUser(userId);
  if (!user || !plexConfigured() || !getSettings().plexSyncEnabled || getSettings().plexDirection === 'from-plex') return null;
  const links = linksByJf(jfId);
  const stats: RunStats = { kind: 'item', matched: links.length, total: links.length, toPlex: 0, toSkjold: 0, errors: 0, done: 0 };
  if (!links.length) {
    // En serie eller sesong (eller noe som ikke er matchet ennå): ta det som er endret for brukeren
    await incrementalUser(user, stats).catch((e) => addLog({ userId, title: 'Plex-synk', change: friendly(e), direction: 'error' }));
    return stats;
  }
  await locked(userId, async () => {
    const ctx = ctxFor(user, stats);
    const plex = await plexStates(ctx.token, links.map((l) => l.rating_key));
    const sk = await jfStates(userId, [jfId]);
    for (const l of links) await processPair(ctx, l, plex.get(l.rating_key), sk.get(jfId));
    if (ctx.touchedSkjold.v) void refreshRowsFor(`j:${userId}:`).catch(() => undefined);
  }).catch((e) => addLog({ userId, title: links[0]!.title, change: friendly(e), direction: 'error' }));
  return stats;
}

/** Synk ett Plex-element for én bruker (webhook fra Plex). */
export async function syncPlexItem(user: PlexUserRow, ratingKey: string): Promise<RunStats> {
  const stats: RunStats = { kind: 'item', matched: 0, total: 1, toPlex: 0, toSkjold: 0, errors: 0, done: 0 };
  assertReady();
  let link = linkByKey(ratingKey);
  const token = tokenFor(user);
  if (!link) {
    // Ikke matchet ennå: match dette ene elementet
    const r = await pms<any>(plexBase(), 'GET', `/library/metadata/${encodeURIComponent(ratingKey)}`, { token, query: { includeGuids: 1 } });
    const it = plexItem(r?.MediaContainer?.Metadata?.[0]);
    if (!it) return stats;
    let shows = new Map<string, ProviderIds>();
    if (it.kind === 'episode' && it.showKey) {
      const s = await pms<any>(plexBase(), 'GET', `/library/metadata/${encodeURIComponent(it.showKey)}`, { token, query: { includeGuids: 1 } }).catch(() => null);
      const ids: ProviderIds = {};
      for (const g of s?.MediaContainer?.Metadata?.[0]?.Guid ?? []) {
        const x = /^(imdb|tmdb|tvdb):\/\/(.+)$/.exec(String(g.id ?? ''));
        if (x) ids[x[1] as keyof ProviderIds] ??= x[2];
      }
      shows = new Map([[it.showKey, ids]]);
    }
    await matchAll([it], shows);
    link = linkByKey(ratingKey);
    if (!link) return stats;
  }
  stats.matched = 1;
  const l = link;
  await locked(user.user_id, async () => {
    const ctx = ctxFor(user, stats);
    const plex = await plexStates(token, [l.rating_key]);
    const sk = await jfStates(user.user_id, [l.jf_id]);
    await processPair(ctx, l, plex.get(l.rating_key), sk.get(l.jf_id));
    if (ctx.touchedSkjold.v) void refreshRowsFor(`j:${user.user_id}:`).catch(() => undefined);
  });
  return stats;
}

// ---------- hendelser og tidsplan ----------

const pendingItems = new Map<string, ReturnType<typeof setTimeout>>();
/** Ventetid før en endring i Skjold sendes (flere hendelser på rad blir én). Tester setter 0. */
export let ITEM_DEBOUNCE_MS = 1500;
export const setItemDebounce = (ms: number) => void (ITEM_DEBOUNCE_MS = ms);
/** Siste kall fra en hendelse (for tester). */
export let lastItemSync: Promise<unknown> = Promise.resolve();

let timer: ReturnType<typeof setInterval> | null = null;
let started = false;

export function startPlexSync() {
  if (started) return;
  started = true;
  onWatchChange((userId, itemId) => {
    if (!plexConfigured() || !getSettings().plexSyncEnabled || !linkedUser(userId)) return;
    const key = `${userId}:${itemId}`;
    clearTimeout(pendingItems.get(key));
    pendingItems.set(
      key,
      setTimeout(() => {
        pendingItems.delete(key);
        lastItemSync = syncSkjoldItem(userId, itemId).catch(() => undefined);
      }, ITEM_DEBOUNCE_MS),
    );
  });
  const tick = () => {
    status.nextRunAt = new Date(Date.now() + INTERVAL_MS).toISOString();
    const s = getSettings();
    if (!s.plexSyncEnabled || !plexConfigured() || !engineActive() || !linkedUsers().length) return;
    void syncNow().catch(() => undefined);
  };
  status.nextRunAt = new Date(Date.now() + 60_000).toISOString();
  // Første kjøring et minutt etter oppstart (Jellyfin må være klar), deretter hvert 10. minutt
  setTimeout(() => {
    tick();
    timer = setInterval(tick, INTERVAL_MS);
    timer.unref?.();
  }, 60_000).unref?.();
}
