/**
 * Jellyfin mode: «Hopp over intro» and trickplay without the owner doing anything.
 *
 * Intro / credits markers: Jellyfin 10.11 only has media segments when a segment-provider plugin (e.g. Intro Skipper)
 * is installed – out of the box there is nothing to skip. The bundled Jellyfin sees the same files as Skjold (same
 * container), so Skjold runs its own detector (segments/detect.ts: chapter names + Chromaprint audio fingerprints
 * compared between neighbouring episodes, exactly as in builtin mode) per season and stores the result in
 * jf_segments (source 'detected' / 'chapter'). items.ts segmentsFor() merges them under Jellyfin's own segments.
 *
 *  - A poller finds new or changed seasons (episode ids + file sizes + marker kinds → signature in jf_segment_scans)
 *    and queues them on Skjold's «segments» queue (one at a time) – «… og når media legges til».
 *  - «Analyser media» (Planlagte oppgaver) queues every season not analysed yet – «planlagt oppgave».
 *  - «Finn intro og rulletekst» (Intro og forhåndsbilder) does the same and also retries, once per signature, seasons
 *    where episodes still lack intro or credits (planMarkerRun); `force` retries them again.
 *  - Results from builtin mode (same file paths) are reused, so a server that switched engine keeps its markers.
 *  - Items with a manual Skjold override (jf_segment_overrides) are never touched.
 *
 * Trickplay: Jellyfin makes trickplay during library scans only for items it scans from then on; for libraries that
 * already existed (switch from builtin, older libraries) «Generate Trickplay Images» is started once (Jellyfin runs it
 * at below-normal priority with one thread).
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { all, get, run, tx } from '../../db.js';
import { getSettings, onSettingsChange } from '../../settings.js';
import { enqueue, listTasks } from '../../tasks.js';
import { newId, now } from '../../util/misc.js';
import { engineActive, engineState } from '../state.js';
import { jf, seconds } from './client.js';
import type { Dto } from './map.js';
import {
  detectEpisodes, computeFingerprint, packFingerprint, unpackFingerprint, type Ep, type DetectedSegment,
} from '../../segments/detect.js';
import type { Chapter } from '../../library/probe.js';
import './store.js';

type Kinds = { intro: boolean; credits: boolean };

/** «Suits – Sesong 6» for aktivitetsknappen. */
export const seasonItem = (r: { seriesName: string; label: string }) =>
  r.seriesName && r.label.startsWith(r.seriesName) && r.label.length > r.seriesName.length ? `${r.seriesName} – ${r.label.slice(r.seriesName.length).trim()}` : r.label;

interface EpisodeRef {
  id: string;
  seasonId: string;
  seriesId: string | null;
  seriesName: string;
  label: string;
  index: number;
  season: number;
  path: string | null;
  /** Jellyfin has trickplay images for the episode (only filled with `listSeasons({ trickplay: true })`). */
  trickplay?: boolean;
}

/** Marker kinds for automatic detection of new media and for «Analyser media» (pure – tested). */
export function markerKinds(s: { introMarkersMode: string; creditsMarkersMode: string; segmentDetection?: boolean }, trigger: 'added' | 'scheduled'): Kinds {
  if (s.segmentDetection === false) return { intro: false, credits: false };
  const on = (m: string) => (trigger === 'added' ? m === 'scheduledAndAdded' : m !== 'never');
  return { intro: on(s.introMarkersMode), credits: on(s.creditsMarkersMode) };
}

/** Signature of a season for the given kinds: changes when episodes are added/replaced or the kinds change (pure – tested). */
export function seasonSignature(eps: { id: string; size: number }[], kinds: Kinds): string {
  const body = [...eps].sort((a, b) => a.id.localeCompare(b.id)).map((e) => `${e.id}:${e.size}`).join(',');
  return `${kinds.intro ? 'i' : ''}${kinds.credits ? 'c' : ''}|${crypto.createHash('sha1').update(body).digest('hex')}`;
}

const sigParts = (sig: string) => {
  const i = sig.indexOf('|');
  return i < 0 ? { kinds: '', hash: sig } : { kinds: sig.slice(0, i), hash: sig.slice(i + 1) };
};

/**
 * Dekker en lagret signatur det vi vil analysere nå? Ja når filene er de samme og alle typene vi vil ha (i = intro,
 * c = rulletekst) var med sist. Før måtte signaturen være helt lik, så «i» (nye filer) og «ic» (vedlikeholdsvinduet)
 * analyserte de samme sesongene om igjen hver gang de byttet på (ren – testet).
 */
export function sigCovers(stored: string | null | undefined, wanted: string): boolean {
  if (!stored) return false;
  const a = sigParts(stored);
  const b = sigParts(wanted);
  return a.hash === b.hash && [...b.kinds].every((k) => a.kinds.includes(k));
}

/** Signaturen som lagres etter en analyse: typene fra forrige gang beholdes når filene er de samme (ren – testet). */
export function mergeSig(prev: string | null | undefined, sig: string): string {
  if (!prev) return sig;
  const a = sigParts(prev);
  const b = sigParts(sig);
  if (a.hash !== b.hash) return sig;
  return `${a.kinds.includes('i') || b.kinds.includes('i') ? 'i' : ''}${a.kinds.includes('c') || b.kinds.includes('c') ? 'c' : ''}|${b.hash}`;
}

/** Jellyfin chapters (StartPositionTicks + Name) → Skjold chapters with end times (pure – tested). */
export function chaptersOf(list: Dto[] | null | undefined, duration: number): Chapter[] {
  const cs = (list ?? [])
    .map((c) => ({ start: seconds(c.StartPositionTicks ?? 0), title: typeof c.Name === 'string' ? c.Name : null }))
    .sort((a, b) => a.start - b.start);
  return cs.map((c, i) => ({ start: c.start, end: i + 1 < cs.length ? cs[i + 1]!.start : duration, title: c.title }));
}

const fileSize = (p: string | null) => {
  try {
    return p ? fs.statSync(p).size : -1;
  } catch {
    return -1;
  }
};

/** All episodes (light fields), grouped by season and sorted by episode number. */
async function listSeasons(opts: { trickplay?: boolean } = {}): Promise<Map<string, EpisodeRef[]>> {
  const out = new Map<string, EpisodeRef[]>();
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const r = await jf<{ Items: Dto[]; TotalRecordCount: number }>('GET', '/Items', {
      query: {
        recursive: true, includeItemTypes: 'Episode', fields: opts.trickplay ? 'Path,Trickplay' : 'Path', enableImages: false, enableUserData: false,
        isMissing: false, startIndex: start, limit: pageSize, sortBy: 'SortName',
      },
      timeoutMs: 120_000,
    });
    for (const d of r.Items ?? []) {
      if (d.LocationType === 'Virtual' || !d.Path) continue;
      const seasonId = d.SeasonId ?? d.ParentId;
      if (!seasonId) continue;
      const list = out.get(seasonId) ?? [];
      list.push({
        id: d.Id, seasonId, seriesId: d.SeriesId ?? null, seriesName: d.SeriesName ?? '', index: d.IndexNumber ?? 9999, season: d.ParentIndexNumber ?? 0, path: d.Path,
        ...(opts.trickplay ? { trickplay: hasTrickplay(d) } : {}),
        label: `${d.SeriesName ?? ''} ${d.SeasonName ?? (d.ParentIndexNumber != null ? `Sesong ${d.ParentIndexNumber}` : '')}`.trim(),
      });
      out.set(seasonId, list);
    }
    if (!r.Items?.length || start + pageSize >= (r.TotalRecordCount ?? 0)) break;
  }
  for (const list of out.values()) list.sort((a, b) => a.index - b.index);
  return out;
}

/** Fingerprint cache for Jellyfin media sources (invalidated when the file size changes). */
function fingerprintFn(sizes: Map<string, number>) {
  return async (ep: Ep, region: 'start' | 'end') => {
    const size = sizes.get(ep.sourceId) ?? -1;
    const c = get<{ data: Uint8Array; region_start: number; file_size: number }>(
      'SELECT data, region_start, file_size FROM jf_fingerprints WHERE media_source_id = ? AND region = ?', ep.sourceId, region,
    );
    if (c && c.file_size === size) return { data: unpackFingerprint(c.data), start: c.region_start };
    const fp = await computeFingerprint(ep, region);
    run(
      'INSERT OR REPLACE INTO jf_fingerprints (media_source_id, region, region_start, file_size, data, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ep.sourceId, region, fp.start, size, packFingerprint(fp.data), now(),
    );
    return fp;
  };
}

/** Segments builtin mode already found for the same file (switch builtin → Jellyfin). */
function builtinSegments(filePath: string): { segs: DetectedSegment[]; manual: boolean; analysed: Set<'start' | 'end'> } | null {
  try {
    const src = get<{ id: string; item_id: string }>('SELECT id, item_id FROM media_sources WHERE path = ? LIMIT 1', filePath);
    if (!src) return null;
    const segs = all<{ type: string; start: number; end: number; source: string }>('SELECT type, start, "end", source FROM segments WHERE item_id = ?', src.item_id);
    const analysed = new Set(all<{ region: 'start' | 'end' }>('SELECT region FROM fingerprints WHERE media_source_id = ?', src.id).map((r) => r.region));
    return {
      segs: segs.map((s) => ({ type: s.type as DetectedSegment['type'], start: s.start, end: s.end, source: s.source === 'chapter' ? 'chapter' : 'detected' })),
      manual: segs.some((s) => s.source === 'manual'),
      analysed,
    };
  } catch {
    return null;
  }
}

function saveSeason(results: Map<string, DetectedSegment[]>, kinds: Kinds) {
  const types = ['recap', 'preview', ...(kinds.intro ? ['intro'] : []), ...(kinds.credits ? ['credits'] : [])];
  tx(() => {
    for (const [itemId, segs] of results) {
      if (get('SELECT 1 FROM jf_segment_overrides WHERE item_id = ?', itemId)) continue; // manual wins
      run(`DELETE FROM jf_segments WHERE item_id = ? AND source <> 'manual' AND type IN (${types.map(() => '?').join(',')})`, itemId, ...types);
      const seen = new Set<string>();
      for (const s of segs) {
        if (seen.has(s.type) || !types.includes(s.type)) continue;
        seen.add(s.type);
        run(
          'INSERT INTO jf_segments (item_id, id, type, start, "end", created_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
          itemId, newId(), s.type, Math.round(s.start * 100) / 100, Math.round(s.end * 100) / 100, now(), s.source === 'chapter' ? 'chapter' : 'detected',
        );
      }
    }
  });
}

/**
 * Detect intro / credits for one season of Jellyfin episodes and store them as Skjold segments.
 * `force`: analyser filene selv i stedet for å gjenbruke det den innebygde motoren fant (nytt forsøk / «Finn intro»).
 * `unreadable`: episoder Skjold ikke fant filen til (Jellyfin og Skjold ser ikke de samme mappene).
 */
export async function detectJellyfinSeason(refs: EpisodeRef[], kinds: Kinds, progress: (p: number) => void = () => {}, opts: { force?: boolean } = {}) {
  if (!refs.length || (!kinds.intro && !kinds.credits)) return { episodes: 0, found: 0, unreadable: 0 };
  const r = await jf<{ Items: Dto[] }>('GET', '/Items', {
    query: { ids: refs.map((e) => e.id), fields: 'Path,MediaSources,Chapters', enableImages: false, enableUserData: false },
    timeoutMs: 60_000,
  });
  const order = new Map(refs.map((e, i) => [e.id, i]));
  const sizes = new Map<string, number>();
  const eps: Ep[] = [];
  let unreadable = 0;
  for (const d of (r.Items ?? []).sort((a, b) => (order.get(a.Id) ?? 0) - (order.get(b.Id) ?? 0))) {
    const ms = d.MediaSources?.[0];
    const file = ms?.Path ?? d.Path;
    const duration = seconds(ms?.RunTimeTicks ?? d.RunTimeTicks);
    // Only files Skjold can read itself (bundled Jellyfin: same file system; external Jellyfin: only shared mounts)
    if (!file || !fs.existsSync(file)) {
      unreadable++;
      continue;
    }
    if (duration <= 120) continue;
    sizes.set(ms?.Id ?? d.Id, fileSize(file));
    eps.push({ id: d.Id, sourceId: ms?.Id ?? d.Id, path: file, duration, chapters: chaptersOf(d.Chapters, duration) });
  }
  // Builtin mode analysed these files already: reuse its markers (manual ones stay manual) instead of analysing again
  const imported = new Map<string, DetectedSegment[]>();
  let needDetection = false;
  for (const e of eps) {
    const b = builtinSegments(e.path);
    if (b?.manual && !get('SELECT 1 FROM jf_segment_overrides WHERE item_id = ?', e.id)) {
      tx(() => {
        run('DELETE FROM jf_segments WHERE item_id = ?', e.id);
        for (const s of b.segs) run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)', e.id, newId(), s.type, s.start, s.end, now(), 'manual');
        run('INSERT INTO jf_segment_overrides (item_id, updated_at) VALUES (?, ?) ON CONFLICT(item_id) DO NOTHING', e.id, now());
      });
      continue;
    }
    const done = !opts.force && b && (!kinds.intro || b.analysed.has('start')) && (!kinds.credits || b.analysed.has('end'));
    if (done) imported.set(e.id, b!.segs);
    else needDetection = true;
  }
  const results = needDetection ? await detectEpisodes(eps, kinds, fingerprintFn(sizes), progress) : imported;
  saveSeason(results, kinds);
  return { episodes: eps.length, found: [...results.values()].reduce((n, s) => n + s.filter((x) => x.type === 'intro' || x.type === 'credits').length, 0), unreadable };
}

// ---------- Queueing ----------

let scanning: Promise<MarkerRun> | null = null;
let lastProbe = '';
/** Seasons whose analysis failed (signature → time): not retried for a few hours unless they change. */
const failed = new Map<string, number>();
const FAILED_PAUSE_MS = 6 * 3600_000;
/** Last error per season (shown on «Intro og forhåndsbilder»); cleared when the season succeeds. */
const failReasons = new Map<string, { label: string; message: string; at: string }>();
const noteFailure = (seasonId: string, label: string, e: any) => failReasons.set(seasonId, { label, message: String(e?.message ?? e).slice(0, 300), at: now() });
/** Sesonger som står i kø eller analyseres nå, så de ikke legges i kø to ganger. */
const pending = new Set<string>();

/** Hva «Finn intro og rulletekst» gjorde (svaret fra `POST /api/admin/analysis/run`; web lager meldingen av det). */
export interface MarkerRun {
  /** Sesonger lagt i kø nå (`fresh` + `retry`). */
  queued: number;
  /** Episoder i sesongene som ble lagt i kø. */
  episodes: number;
  /** Nye, endrede eller ikke analysert. */
  fresh: number;
  /** Analysert før, men mangler intro eller rulletekst: prøves på nytt. */
  retry: number;
  /** Episoder uten intro eller rulletekst i sesongene som prøves på nytt. */
  retryEpisodes: number;
  /** Står allerede i kø eller analyseres nå. */
  inQueue: number;
  /** Mangler fortsatt noe etter et nytt forsøk, og filene er ikke endret siden: tas bare med `force`. */
  exhausted: number;
  /** Episoder uten intro eller rulletekst i sesongene i `exhausted`. */
  exhaustedEpisodes: number;
  /** Feilet de siste seks timene: prøves igjen senere (eller med `force`). */
  failedRecently: number;
  /** Intro- og rulletekstmarkører står på «Aldri». */
  disabled?: boolean;
}

const emptyRun = (): MarkerRun => ({ queued: 0, episodes: 0, fresh: 0, retry: 0, retryEpisodes: 0, inQueue: 0, exhausted: 0, exhaustedEpisodes: 0, failedRecently: 0 });

export interface SeasonPlanInput {
  seasonId: string;
  sig: string;
  episodeIds: string[];
}

export interface MarkerState {
  /** jf_segment_scans: signaturen fra forrige analyse og om den var et nytt forsøk. */
  known: Map<string, { signature: string; retried: boolean }>;
  /** Episoder med intro / rulletekst fra Skjolds analyse, og episoder med manuelle markører (røres aldri). */
  intro: Set<string>;
  credits: Set<string>;
  manual: Set<string>;
  pending: Set<string>;
  /** `${seasonId}:${sig}` → tidspunktet analysen feilet. */
  failedAt: Map<string, number>;
}

/**
 * Hvilke sesonger skal analyseres (ren – testet)?
 *  - Nye, endrede eller ikke analysert (signaturen dekker ikke typene vi vil ha) → `fresh`.
 *  - Med `retryMissing` (knappen «Finn intro og rulletekst»): analysert før, men minst én episode mangler en type som er
 *    slått på → `retry`, én gang per signatur. Før ble disse hoppet over for alltid, så knappen sa «ingenting nytt»
 *    selv om oversikten viste «Intro 0/8». Er sesongen allerede prøvd på nytt, telles den som `exhausted` og tas bare
 *    med `force` – noen serier har rett og slett ingen intro, og da skal knappen ikke gå i ring.
 *  Den automatiske kontrollen (nye filer hvert minutt) og vedlikeholdsvinduet prøver aldri på nytt av seg selv.
 */
export function planMarkerRun(
  seasons: SeasonPlanInput[],
  kinds: Kinds,
  st: MarkerState,
  opts: { retryMissing: boolean; force: boolean; now: number },
) {
  const out = { fresh: [] as string[], retry: [] as string[], retryEpisodes: 0, inQueue: 0, exhausted: 0, exhaustedEpisodes: 0, failedRecently: 0 };
  const lacks = (id: string) => !st.manual.has(id) && ((kinds.intro && !st.intro.has(id)) || (kinds.credits && !st.credits.has(id)));
  for (const s of seasons) {
    if (st.pending.has(s.seasonId)) {
      out.inQueue++;
      continue;
    }
    if (!opts.force && opts.now - (st.failedAt.get(`${s.seasonId}:${s.sig}`) ?? 0) <= FAILED_PAUSE_MS) {
      out.failedRecently++;
      continue;
    }
    const k = st.known.get(s.seasonId);
    if (!k || !sigCovers(k.signature, s.sig)) {
      out.fresh.push(s.seasonId);
      continue;
    }
    if (!opts.retryMissing) continue;
    const missing = s.episodeIds.filter(lacks).length;
    if (!missing) continue;
    if (k.retried && !opts.force) {
      out.exhausted++;
      out.exhaustedEpisodes += missing;
      continue;
    }
    out.retry.push(s.seasonId);
    out.retryEpisodes += missing;
  }
  return out;
}

/** Episodene som har intro / rulletekst fra Skjolds analyse, og de med manuelle markører. */
function markerSets() {
  const ids = (sql: string) => new Set(all<{ item_id: string }>(sql).map((r) => r.item_id));
  return {
    intro: ids("SELECT DISTINCT item_id FROM jf_segments WHERE type = 'intro'"),
    credits: ids("SELECT DISTINCT item_id FROM jf_segments WHERE type = 'credits'"),
    manual: ids('SELECT item_id FROM jf_segment_overrides'),
  };
}

/** Analyser én sesong og husk signaturen (og om det var et nytt forsøk). */
async function analyseSeason(
  seasonId: string,
  refs: EpisodeRef[],
  kinds: Kinds,
  opts: { force: boolean; retried: boolean },
  progress: (p: number) => void,
) {
  const r = await detectJellyfinSeason(refs, kinds, progress, { force: opts.force });
  const sig = seasonSignature(refs.map((e) => ({ id: e.id, size: fileSize(e.path) })), kinds);
  const prev = get<{ signature: string }>('SELECT signature FROM jf_segment_scans WHERE season_id = ?', seasonId)?.signature;
  run(
    'INSERT INTO jf_segment_scans (season_id, signature, scanned_at, retried) VALUES (?, ?, ?, ?) ON CONFLICT(season_id) DO UPDATE SET signature = excluded.signature, scanned_at = excluded.scanned_at, retried = excluded.retried',
    seasonId, mergeSig(prev, sig), now(), opts.retried ? 1 : 0,
  );
  // Før ble slike episoder hoppet over i det stille, og sesongen sto som analysert uten funn
  if (r.unreadable) {
    noteFailure(seasonId, refs[0]!.label, `Skjold fant ikke filen til ${r.unreadable} av ${refs.length} ${refs.length === 1 ? 'episode' : 'episoder'} – Skjold må se mediemappene på samme sti som Jellyfin`);
  } else failReasons.delete(seasonId);
  return r;
}

/**
 * Queue detection for every season whose signature doesn't cover the wanted kinds – one background task «Finner
 * intro/rulletekst» that works through them one season at a time. With `retryMissing` (the button) also seasons
 * with episodes that still lack intro or credits, once (see planMarkerRun); `force` also takes those already retried
 * and those that failed recently.
 */
export function queueSeasonScan(trigger: 'added' | 'scheduled' = 'added', opts: { retryMissing?: boolean; force?: boolean } = {}): Promise<MarkerRun> {
  // Den automatiske kontrollen deler en opptelling som allerede pågår. Knappen venter på den og teller selv, så
  // svaret gjelder det knappen ba om.
  if (scanning && !opts.retryMissing && !opts.force) return scanning;
  const prev = scanning;
  const job = (async (): Promise<MarkerRun> => {
    if (prev) await prev.catch(() => undefined);
    if (!engineActive() || !engineState.ready) return emptyRun();
    const kinds = markerKinds(getSettings(), trigger);
    if (!kinds.intro && !kinds.credits) return { ...emptyRun(), disabled: true };
    const seasons = await listSeasons();
    const known = new Map(
      all<{ season_id: string; signature: string; retried: number }>('SELECT season_id, signature, retried FROM jf_segment_scans').map((r) => [r.season_id, { signature: r.signature, retried: !!r.retried }]),
    );
    const input = [...seasons].map(([seasonId, refs]) => ({
      seasonId, sig: seasonSignature(refs.map((e) => ({ id: e.id, size: fileSize(e.path) })), kinds), episodeIds: refs.map((e) => e.id),
    }));
    const plan = planMarkerRun(input, kinds, { known, ...markerSets(), pending, failedAt: failed }, { retryMissing: !!opts.retryMissing, force: !!opts.force, now: Date.now() });
    const sigOf = new Map(input.map((s) => [s.seasonId, s.sig]));
    const todo = [...plan.fresh.map((id) => ({ id, retry: false })), ...plan.retry.map((id) => ({ id, retry: true }))].map((t) => ({
      seasonId: t.id, refs: seasons.get(t.id)!, sig: sigOf.get(t.id)!, retry: t.retry,
    }));
    const result: MarkerRun = {
      queued: todo.length, episodes: todo.reduce((n, t) => n + t.refs.length, 0), fresh: plan.fresh.length, retry: plan.retry.length,
      retryEpisodes: plan.retryEpisodes, inQueue: plan.inQueue, exhausted: plan.exhausted, exhaustedEpisodes: plan.exhaustedEpisodes, failedRecently: plan.failedRecently,
    };
    if (!todo.length) return result;
    for (const t of todo) pending.add(t.seasonId);
    const what = `${todo.length} ${todo.length === 1 ? 'sesong' : 'sesonger'}${plan.retry.length ? `, ${plan.retry.length} på nytt` : ''}`;
    enqueue('segments', 'segments', `Finner intro/rulletekst (${what})`, async (progress) => {
      try {
        for (const [i, t] of todo.entries()) {
          progress(i / todo.length, `Finner intro/rulletekst: ${t.refs[0]!.label} (${i + 1}/${todo.length})`, seasonItem(t.refs[0]!));
          try {
            // Et nytt forsøk analyserer filene selv (gjenbruker ikke det den innebygde motoren fant)
            await analyseSeason(t.seasonId, t.refs, kinds, { force: t.retry, retried: t.retry }, (p) => progress((i + p) / todo.length));
          } catch (e: any) {
            failed.set(`${t.seasonId}:${t.sig}`, Date.now());
            noteFailure(t.seasonId, t.refs[0]!.label, e);
            console.warn(`[engine] markører for ${t.refs[0]!.label}: ${e?.message ?? e}`);
          } finally {
            pending.delete(t.seasonId);
          }
        }
      } finally {
        for (const t of todo) pending.delete(t.seasonId);
        lastProbe = ''; // seasons added while this ran are picked up by the next probe
      }
    }, `jfseg-scan:${newId()}`, { item: seasonItem(todo[0]!.refs[0]!) });
    return result;
  })();
  scanning = job;
  void job.catch(() => undefined).finally(() => {
    if (scanning === job) scanning = null;
  });
  return job;
}

/**
 * Queue detection for the given items' seasons right away («Finn intro» on a show, «Analyser» on the detail page),
 * ignoring earlier results: cached fingerprints are dropped and builtin results are not reused.
 */
export async function queueSeasonsOf(itemIds: string[]): Promise<{ queued: number; episodes: number; disabled?: boolean }> {
  const kinds = markerKinds(getSettings(), 'scheduled');
  if (!kinds.intro && !kinds.credits) return { queued: 0, episodes: 0, disabled: true };
  const seasons = await listSeasons();
  const want = new Set(itemIds);
  let n = 0;
  let episodes = 0;
  for (const [seasonId, refs] of seasons) {
    // a season, its episodes, or the whole show
    if (!want.has(seasonId) && !refs.some((e) => want.has(e.id) || (!!e.seriesId && want.has(e.seriesId)))) continue;
    run('DELETE FROM jf_segment_scans WHERE season_id = ?', seasonId);
    run(`DELETE FROM jf_fingerprints WHERE media_source_id IN (${refs.map(() => '?').join(',')})`, ...refs.map((e) => e.id));
    n++;
    episodes += refs.length;
    pending.add(seasonId);
    enqueue('segments', 'segments', `Finner intro/rulletekst: ${refs[0]!.label}`, async (p) => {
      try {
        // Før ble signaturen lagret med typene for «nye filer», så knappen og vedlikeholdsvinduet tok sesongen igjen
        await analyseSeason(seasonId, refs, kinds, { force: true, retried: true }, p);
      } catch (e) {
        noteFailure(seasonId, refs[0]!.label, e);
        throw e;
      } finally {
        pending.delete(seasonId);
      }
    }, `jfseg:${seasonId}`, { item: seasonItem(refs[0]!) });
  }
  return { queued: n, episodes };
}

/** «Hopp-over-markører» coverage per show (Biblioteker › Innstillinger), same shape as builtin. */
export async function markerCoverage(opts: { trickplay?: boolean } = {}) {
  const seasons = await listSeasons(opts);
  // Samme kilder som planMarkerRun bruker for å velge hva knappen prøver på nytt
  const { intro, credits, manual } = markerSets();
  const scanned = new Set(all<{ season_id: string }>('SELECT season_id FROM jf_segment_scans').map((r) => r.season_id));
  const shows = new Map<string, { id: string; title: string; episodes: number; intro: number; credits: number; manual: number; analysed: number; trickplay: number; error: string | null }>();
  for (const [seasonId, refs] of seasons) {
    for (const e of refs) {
      if (!e.seriesId) continue;
      const sh = shows.get(e.seriesId) ?? { id: e.seriesId, title: e.seriesName, episodes: 0, intro: 0, credits: 0, manual: 0, analysed: 0, trickplay: 0, error: null };
      if (e.trickplay) sh.trickplay++;
      if (!sh.error && failReasons.has(seasonId)) sh.error = failReasons.get(seasonId)!.message;
      sh.episodes++;
      if (intro.has(e.id)) sh.intro++;
      if (credits.has(e.id)) sh.credits++;
      if (manual.has(e.id)) sh.manual++;
      if (scanned.has(seasonId)) sh.analysed++;
      shows.set(e.seriesId, sh);
    }
  }
  return [...shows.values()].sort((a, b) => a.title.localeCompare(b.title, 'nb'));
}

/** Jellyfin's `Trickplay` field holds at least one resolution with thumbnails (pure – tested). */
export function hasTrickplay(d: Dto): boolean {
  const bySource = d?.Trickplay;
  if (!bySource || typeof bySource !== 'object') return false;
  return Object.values(bySource).some((byWidth: any) => byWidth && Object.values(byWidth).some((t: any) => (t?.ThumbnailCount ?? 0) > 0));
}

/** Movies: how many there are, and how many have trickplay and credits markers. */
async function movieCoverage() {
  const credits = new Set(all<{ item_id: string }>("SELECT DISTINCT item_id FROM jf_segments WHERE type = 'credits'").map((r) => r.item_id));
  let total = 0, trickplay = 0, withCredits = 0;
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const r = await jf<{ Items: Dto[]; TotalRecordCount: number }>('GET', '/Items', {
      query: { recursive: true, includeItemTypes: 'Movie', fields: 'Trickplay', enableImages: false, enableUserData: false, isMissing: false, startIndex: start, limit: pageSize },
      timeoutMs: 120_000,
    });
    for (const d of r.Items ?? []) {
      total++;
      if (hasTrickplay(d)) trickplay++;
      if (credits.has(d.Id)) withCredits++;
    }
    if (!r.Items?.length || start + pageSize >= (r.TotalRecordCount ?? 0)) break;
  }
  return { total, trickplay, credits: withCredits };
}

/** Jellyfin's own tasks for trickplay and media segments, with state and last result. */
async function analysisTasks() {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  return tasks
    .filter((t) => /trickplay|segment|intro|credit/i.test(`${t.Key} ${t.Name}`) && !/clean/i.test(t.Key ?? ''))
    .map((t) => ({
      id: String(t.Id),
      kind: /trickplay/i.test(`${t.Key} ${t.Name}`) ? ('trickplay' as const) : ('segments' as const),
      name: /trickplay/i.test(`${t.Key} ${t.Name}`) ? 'Lag forhåndsbilder (trickplay)' : /segment/i.test(`${t.Key} ${t.Name}`) ? 'Mediesegmenter (Jellyfin-plugins)' : String(t.Name ?? t.Key),
      state: t.State === 'Running' ? ('running' as const) : t.State === 'Cancelling' ? ('cancelling' as const) : ('idle' as const),
      progress: typeof t.CurrentProgressPercentage === 'number' ? t.CurrentProgressPercentage / 100 : null,
      lastStatus: t.LastExecutionResult?.Status ?? null,
      lastEnd: t.LastExecutionResult?.EndTimeUtc ?? null,
      lastError: t.LastExecutionResult?.ErrorMessage ?? t.LastExecutionResult?.LongErrorMessage ?? null,
    }));
}

/**
 * Settings › «Intro og forhåndsbilder»: per show how many episodes have intro, credits and trickplay, the movies,
 * Jellyfin's tasks, Skjold's own detection queue and the latest errors.
 */
export async function analysisOverview() {
  // Dekningen går gjennom alle episoder og filmer i Jellyfin og kan ta lang tid på store biblioteker. Den hentes i
  // bakgrunnen (én telling om gangen) og gjenbrukes i to minutter, så siden får svar med en gang. Før ble den
  // hentet på nytt ved hver oppdatering (hvert 5. sekund), forespørslene hopet seg opp og siden ble stående på «Laster …».
  if (!coverage || Date.now() - coverage.at > COVERAGE_TTL_MS) {
    const job = refreshCoverage();
    if (!coverage) await Promise.race([job.catch(() => undefined), new Promise((r) => setTimeout(r, COVERAGE_FIRST_WAIT_MS))]);
  }
  const tasks = await analysisTasks().catch(() => []);
  const queue = listTasks()
    .filter((t) => t.type === 'segments' && (t.status === 'queued' || t.status === 'running'))
    .map((t) => ({ id: t.id, title: t.title, status: t.status, progress: t.progress }));
  const failures = [...failReasons.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  return {
    modes: { intro: getSettings().introMarkersMode, credits: getSettings().creditsMarkersMode, trickplay: getSettings().trickplayMode },
    shows: coverage?.shows ?? [],
    movies: coverage?.movies ?? { total: 0, trickplay: 0, credits: 0 },
    coverage: {
      loading: !coverage,
      refreshing: coverageJob !== null,
      at: coverage ? new Date(coverage.at).toISOString() : null,
      error: coverageError,
    },
    tasks,
    queue,
    failures,
  };
}

type Coverage = { shows: Awaited<ReturnType<typeof markerCoverage>>; movies: Awaited<ReturnType<typeof movieCoverage>>; at: number };
let coverage: Coverage | null = null;
let coverageJob: Promise<Coverage> | null = null;
let coverageError: string | null = null;
const COVERAGE_TTL_MS = Number(process.env.SKJOLD_ANALYSIS_TTL_MS || 120_000);
/** Første gang: vent så lenge på tellingen før siden får svar uten den. */
const COVERAGE_FIRST_WAIT_MS = Number(process.env.SKJOLD_ANALYSIS_WAIT_MS || 4_000);

function refreshCoverage(): Promise<Coverage> {
  if (!coverageJob) {
    const job = (async () => {
      try {
        const [shows, movies] = await Promise.all([markerCoverage({ trickplay: true }), movieCoverage()]);
        coverage = { shows, movies, at: Date.now() };
        coverageError = null;
        return coverage;
      } catch (e) {
        coverageError = e instanceof Error ? e.message : String(e);
        throw e;
      } finally {
        coverageJob = null;
      }
    })();
    job.catch(() => undefined);
    coverageJob = job;
  }
  return coverageJob;
}

/** Etter «Start»: tell på nytt ved neste oppdatering. */
export function invalidateCoverage() {
  if (coverage) coverage.at = 0;
}

/**
 * Start trickplay now: without `itemId` Jellyfin's «Generate Trickplay Images» for everything that lacks it; with an
 * item (film, show, season, episode) a refresh of that item that makes its trickplay again.
 */
export async function startTrickplay(itemId?: string) {
  if (itemId) {
    await jf('POST', `/Items/${itemId}/Refresh`, {
      query: { metadataRefreshMode: 'Default', imageRefreshMode: 'Default', replaceAllMetadata: false, replaceAllImages: false, regenerateTrickplay: true },
    });
    return { started: 'item' as const };
  }
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  const t = tasks.find((x) => x.Key === 'RefreshTrickplayImages') ?? tasks.find((x) => /trickplay/i.test(`${x.Key} ${x.Name}`));
  if (!t) throw new Error('Fant ikke trickplay-oppgaven i Jellyfin');
  if (t.State !== 'Running') await jf('POST', `/ScheduledTasks/Running/${t.Id}`);
  console.log('[engine] trickplay: «Generate Trickplay Images» startet fra «Intro og forhåndsbilder»');
  return { started: 'task' as const };
}

/**
 * «Finn intro og rulletekst» for everything: every season that is new, changed or not analysed yet, plus (once) the
 * seasons where episodes still lack intro or credits. `force`: also those already retried and those that failed recently.
 */
export const queueAllMarkers = (opts: { force?: boolean } = {}) => queueSeasonScan('scheduled', { retryMissing: true, force: !!opts.force });

// ---------- Trickplay for existing libraries ----------

const state = (key: string) => get<{ value: string }>('SELECT value FROM jf_state WHERE key = ?', key)?.value ?? null;
const setState = (key: string, value: string) =>
  run('INSERT INTO jf_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);

/** Start Jellyfin's «Generate Trickplay Images» once per Jellyfin server (existing / migrated libraries). */
export async function kickTrickplayOnce() {
  if (getSettings().trickplayMode === 'never') return false;
  const key = `trickplay-kick:${engineState.serverId ?? ''}`;
  if (state(key)) return false;
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  const t = tasks.find((x) => x.Key === 'RefreshTrickplayImages') ?? tasks.find((x) => /trickplay/i.test(`${x.Key} ${x.Name}`));
  if (!t) return false;
  if (t.State !== 'Running') await jf('POST', `/ScheduledTasks/Running/${t.Id}`);
  setState(key, now());
  console.log('[engine] trickplay: startet «Generate Trickplay Images» én gang for eksisterende biblioteker');
  return true;
}

/**
 * Skal «Generate Trickplay Images» startes igjen? Ja når forrige kjøring ble stoppet fordi Jellyfin startet på nytt
 * («Aborted» – f.eks. en oppdatering av serveren), den sluttet for under et døgn siden og vi ikke allerede har startet
 * den igjen for akkurat den kjøringen. «Cancelled» (vedlikeholdsvinduet tok slutt, eller stoppet for hånd) lar vi være (ren – testet).
 */
export function shouldResumeTrickplay(task: Dto | undefined, opts: { mode: string; resumedFor: string | null; now: number }): boolean {
  if (!task || opts.mode === 'never' || task.State === 'Running') return false;
  const r = task.LastExecutionResult;
  if (!r || r.Status !== 'Aborted' || !r.EndTimeUtc) return false;
  if (opts.resumedFor === r.EndTimeUtc) return false;
  const end = Date.parse(r.EndTimeUtc);
  return Number.isFinite(end) && opts.now - end < 24 * 3600_000;
}

/** Etter en omstart av Jellyfin: fortsett trickplay-jobben som ble stoppet (den hopper over det som er laget). */
export async function resumeInterruptedTrickplay() {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  const t = tasks.find((x) => x.Key === 'RefreshTrickplayImages') ?? tasks.find((x) => /trickplay/i.test(`${x.Key} ${x.Name}`));
  const key = `trickplay-resume:${engineState.serverId ?? ''}`;
  if (!shouldResumeTrickplay(t, { mode: getSettings().trickplayMode, resumedFor: state(key), now: Date.now() })) return false;
  await jf('POST', `/ScheduledTasks/Running/${t!.Id}`);
  setState(key, String(t!.LastExecutionResult.EndTimeUtc));
  console.log('[engine] trickplay: Jellyfin startet på nytt midt i jobben – fortsetter «Generate Trickplay Images»');
  return true;
}

// ---------- Lifecycle ----------

let started = false;
let lastProbeAt = 0;
let lastFull = 0;
const PROBE_MS = Number(process.env.SKJOLD_SEGMENT_PROBE_MS || 60_000);
const FULL_MS = 6 * 3600_000;

/** Cheap check every minute: newest episode / episode count changed (and no library scan running) → look for new seasons. */
async function probe() {
  if (!engineActive() || !engineState.ready) return;
  const kinds = markerKinds(getSettings(), 'added');
  if (!kinds.intro && !kinds.credits) return;
  const vfs = await jf<Dto[]>('GET', '/Library/VirtualFolders');
  if (vfs.some((v) => v.RefreshStatus && v.RefreshStatus !== 'Idle')) return; // wait until Jellyfin's scan is done
  const r = await jf<{ Items: Dto[]; TotalRecordCount: number }>('GET', '/Items', {
    query: { recursive: true, includeItemTypes: 'Episode', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 1, enableImages: false, enableUserData: false, enableTotalRecordCount: true },
  });
  const key = `${r.TotalRecordCount}:${r.Items?.[0]?.Id ?? ''}`;
  const since = new Date(lastProbeAt - 10_000).toISOString();
  const probedAt = Date.now();
  // Replaced files keep their item id – Jellyfin saves the item again when it notices the change
  const changed = key === lastProbe && lastProbeAt
    ? (await jf<{ TotalRecordCount: number }>('GET', '/Items', {
        query: { recursive: true, includeItemTypes: 'Episode', minDateLastSaved: since, limit: 0, enableTotalRecordCount: true, enableImages: false },
      })).TotalRecordCount > 0
    : true;
  lastProbeAt = probedAt;
  if (!changed && Date.now() - lastFull < FULL_MS) return;
  lastProbe = key;
  lastFull = Date.now();
  const n = (await queueSeasonScan('added')).queued;
  if (n) console.log(`[engine] markører: ${n} sesong(er) i kø for intro/rulletekst`);
}

/** Called each time the engine becomes ready. */
export function startJellyfinAnalysis() {
  lastProbe = '';
  // Trickplay kick after Jellyfin had time to start up (its own startup scan runs first)
  setTimeout(
    () =>
      void kickTrickplayOnce()
        .then((kicked) => (kicked ? false : resumeInterruptedTrickplay()))
        .catch((e) => console.warn(`[engine] trickplay: ${e?.message ?? e}`)),
    60_000,
  ).unref();
  if (started) return;
  started = true;
  const tick = () => void probe().catch((e) => console.warn(`[engine] markører: ${e?.message ?? e}`));
  setTimeout(tick, 15_000).unref();
  setInterval(tick, PROBE_MS).unref();
  onSettingsChange((changed) => {
    if (changed.some((k) => k === 'introMarkersMode' || k === 'creditsMarkersMode' || k === 'segmentDetection')) {
      lastProbe = '';
      tick();
    }
  });
}
