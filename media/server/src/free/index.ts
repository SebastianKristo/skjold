/**
 * Gratis filmer (docs/GRATIS-FILMER.md): samler radene, søket og detaljene fra kildene, og bestemmer hvem som
 * får se modulen. Ruter: routes/free.ts.
 *
 * Av som standard. Når den er på, ser bare administratorer den, til en administrator velger «Alle brukere».
 * Barneprofiler ser den aldri (kildene har ingen aldersgrenser).
 */
import type { FastifyInstance } from 'fastify';
import type { AuthUser } from '../auth.js';
import { getSettings, onSettingsChange, type Settings } from '../settings.js';
import { badRequest, HttpError } from '../util/misc.js';
import { archiveClassics, archiveCuratedSeries, archiveDetail, archiveList, archivePopular, archiveSearch } from './archive.js';
import { blenderDetail, blenderList, blenderSearch } from './blender.js';
import { clearFreeCache, pruneFreeCache } from './cache.js';
import { commonsDetail, commonsList, commonsSearch } from './commons.js';
import { decorateDetail, decorateItems, listFreeDownloads, resumeFreeDownloads } from './download.js';
import { errorText } from './http.js';
import { norm } from './text.js';
import { FREE_SOURCES, SOURCE_LABEL, type FreeDetail, type FreeItem, type FreeRow, type FreeSource, type SourceError } from './types.js';
import { youtubeDetail, youtubeList, youtubeSearch } from './youtube.js';

export type { FreeDetail, FreeItem, FreeRow, FreeSource } from './types.js';
export { listFreeDownloads };

/** Radene fra Internet Archive: tittel og samling. */
export const ARCHIVE_ROWS: { id: string; title: string; collection: string }[] = [
  { id: 'klassikere', title: 'Klassikere', collection: 'feature_films' },
  { id: 'film-noir', title: 'Film noir', collection: 'film_noir' },
  { id: 'skrekk', title: 'Skrekk og science fiction', collection: 'SciFi_Horror' },
  { id: 'stumfilm', title: 'Stumfilm', collection: 'silent_films' },
  { id: 'komedie', title: 'Komedie', collection: 'Comedy_Films' },
];

/** Det klientene trenger i GET /api/system/info. Når modulen er av, står bare `enabled: false`. */
export function freeFilmsInfo(): { enabled: boolean; visibility?: 'admins' | 'all' } {
  const s = getSettings();
  return s.freeFilmsEnabled ? { enabled: true, visibility: s.freeFilmsVisibility } : { enabled: false };
}

/** Får denne brukeren se Gratis filmer? */
export function canSeeFreeFilms(user: Pick<AuthUser, 'isAdmin' | 'isKid'> | null | undefined, s: Pick<Settings, 'freeFilmsEnabled' | 'freeFilmsVisibility'> = getSettings()): boolean {
  if (!user || !s.freeFilmsEnabled || user.isKid) return false;
  return s.freeFilmsVisibility === 'all' || user.isAdmin;
}

/** Kaster 404 når modulen er av (den finnes ikke for klientene), 403 når brukeren ikke har tilgang. */
export function requireFreeFilms(user: AuthUser | null | undefined) {
  const s = getSettings();
  if (!s.freeFilmsEnabled) throw new HttpError(404, 'Gratis filmer er slått av på denne serveren');
  if (!canSeeFreeFilms(user, s)) throw new HttpError(403, user?.isKid ? 'Gratis filmer er ikke tilgjengelig i barneprofiler' : 'Bare administratorer har tilgang til Gratis filmer');
}

const sourcesOn = (): Set<FreeSource> => new Set((getSettings().freeFilmsSources ?? FREE_SOURCES).filter((x) => FREE_SOURCES.includes(x)));
const apiKey = () => getSettings().youtubeApiKey || '';

/** Kan byttes ut i testene: titler (normalisert «tittel|år») som allerede finnes i biblioteket. */
export const freeLibraryDeps = {
  async titles(userId: string): Promise<Set<string>> {
    const { engineActive } = await import('../engine/state.js');
    const out = new Set<string>();
    const add = (title: unknown, year: unknown) => {
      if (typeof title === 'string' && title) out.add(`${norm(title)}|${Number(year) || ''}`);
    };
    if (!engineActive()) {
      const { all } = await import('../db.js');
      for (const r of all<{ title: string; year: number | null }>("SELECT title, year FROM items WHERE type IN ('movie', 'show')")) add(r.title, r.year);
      return out;
    }
    const { queryItems } = await import('../engine/jellyfin/items.js');
    const r = await queryItems(userId, { includeItemTypes: 'Movie,Series', fields: 'ProductionYear', enableImageTypes: '', limit: 50000 } as any);
    for (const d of r.Items ?? []) add((d as any).Name, (d as any).ProductionYear);
    return out;
  },
};

let titleCache: { at: number; userId: string; v: Promise<Set<string>> } | null = null;
function libraryTitles(userId: string): Promise<Set<string>> {
  if (titleCache && titleCache.userId === userId && Date.now() - titleCache.at < 120_000) return titleCache.v;
  const v = freeLibraryDeps.titles(userId).catch(() => new Set<string>());
  titleCache = { at: Date.now(), userId, v };
  return v;
}

/** Finnes en film med samme tittel og år allerede i biblioteket? (Uten år: bare tittelen.) */
export function inLibrary(it: Pick<FreeItem, 'title' | 'year'>, titles: Set<string>): boolean {
  const t = norm(it.title.replace(/\((1[89]\d\d|20\d\d)\)/g, ' '));
  return titles.has(`${t}|${it.year ?? ''}`) || (it.year != null && (titles.has(`${t}|${it.year - 1}`) || titles.has(`${t}|${it.year + 1}`)));
}

/** «Ikke i biblioteket ennå»: forslagene uten det som er lastet ned eller finnes i biblioteket fra før. */
export function notInLibrary(items: FreeItem[], titles: Set<string>, max = 30): FreeItem[] {
  const seen = new Set<string>();
  return items
    .filter((it) => {
      if (seen.has(it.id)) return false;
      seen.add(it.id);
      if (it.download && (it.download.status === 'done' || it.download.status === 'running' || it.download.status === 'queued')) return false;
      return !inLibrary(it, titles);
    })
    .slice(0, max);
}

/** Alle radene. En kilde som feiler gir en melding i `errors`; resten vises likevel. */
export async function freeRows(user?: Pick<AuthUser, 'id' | 'isAdmin'> | null): Promise<{ rows: FreeRow[]; errors: SourceError[] }> {
  pruneSometimes();
  const on = sourcesOn();
  const errors: SourceError[] = [];
  const fail = (source: FreeSource, e: unknown) => {
    const message = errorText(e);
    if (!errors.some((x) => x.source === source && x.message === message)) errors.push({ source, message });
  };
  const tasks: Promise<FreeRow | null>[] = [];
  let suggest: Promise<[FreeItem[], FreeItem[]]> | null = null;
  if (on.has('archive')) {
    // Forslagene øverst: populære og kjente klassikere, rangert etter nedlastinger og vurderinger
    const popular = archivePopular().catch((e) => (fail('archive', e), [] as FreeItem[]));
    const classics = archiveClassics().catch((e) => (fail('archive', e), [] as FreeItem[]));
    suggest = Promise.all([popular, classics]);
    tasks.push(popular.then((items) => ({ id: 'populaert', title: user?.isAdmin ? 'Populært å laste ned' : 'Populært', source: 'archive' as const, layout: 'poster' as const, items })));
    tasks.push(classics.then((items) => ({ id: 'kjente-klassikere', title: 'Kjente klassikere', source: 'archive' as const, layout: 'poster' as const, items })));
    tasks.push(
      archiveCuratedSeries().then(
        (items) => ({ id: 'serier', title: 'Serier og tegnefilmer', source: 'archive' as const, layout: 'poster' as const, items }),
        (e) => (fail('archive', e), null),
      ),
    );
    for (const r of ARCHIVE_ROWS) {
      tasks.push(
        archiveList(r.collection).then(
          (items) => ({ id: r.id, title: r.title, source: 'archive' as const, layout: 'poster' as const, items }),
          (e) => (fail('archive', e), null),
        ),
      );
    }
  }
  if (on.has('youtube')) {
    tasks.push(
      youtubeList(apiKey()).then(({ items, errors: errs }) => {
        errs.forEach((x) => errors.push(x));
        return { id: 'youtube', title: 'Fra YouTube', source: 'youtube' as const, layout: 'thumb' as const, items };
      }),
    );
  }
  if (on.has('blender') || on.has('commons')) {
    tasks.push(
      Promise.all([
        on.has('blender') ? blenderList().catch((e) => (fail('blender', e), [] as FreeItem[])) : Promise.resolve([] as FreeItem[]),
        on.has('commons') ? commonsList().catch((e) => (fail('commons', e), [] as FreeItem[])) : Promise.resolve([] as FreeItem[]),
      ]).then(([b, c]) => ({
        id: 'kortfilmer',
        title: 'Kortfilmer og dokumentarer',
        source: on.has('blender') ? ('blender' as const) : ('commons' as const),
        layout: 'thumb' as const,
        items: [...b, ...c],
      })),
    );
  }
  const rows = (await Promise.all(tasks)).filter((r): r is FreeRow => !!r && r.items.length > 0).map((r) => ({ ...r, items: decorateItems(r.items) }));
  // «Ikke i biblioteket ennå» – bare for administratorer (bare de kan laste ned)
  if (suggest && user?.isAdmin) {
    const [popular, classics] = await suggest;
    const titles = await libraryTitles(user.id);
    const items = notInLibrary(decorateItems([...classics, ...popular]), titles);
    if (items.length) rows.splice(Math.min(2, rows.length), 0, { id: 'ikke-i-biblioteket', title: 'Ikke i biblioteket ennå', source: 'archive', layout: 'poster', items });
  }
  return { rows, errors };
}

/** Søk i alle kildene. Svarer med én seksjon per kilde. */
export async function freeSearch(q: string): Promise<{ query: string; sections: { source: FreeSource; title: string; items: FreeItem[] }[]; errors: SourceError[] }> {
  const query = String(q ?? '').trim().slice(0, 100);
  if (query.length < 2) throw badRequest('Skriv minst to tegn');
  const on = sourcesOn();
  const errors: SourceError[] = [];
  const run = async (source: FreeSource, fn: () => Promise<FreeItem[]> | FreeItem[]) => {
    if (!on.has(source)) return { source, title: SOURCE_LABEL[source], items: [] as FreeItem[] };
    try {
      return { source, title: SOURCE_LABEL[source], items: await fn() };
    } catch (e) {
      errors.push({ source, message: errorText(e) });
      return { source, title: SOURCE_LABEL[source], items: [] as FreeItem[] };
    }
  };
  const sections = await Promise.all([
    run('archive', () => archiveSearch(query)),
    run('youtube', () => youtubeSearch(query, apiKey())),
    run('blender', () => blenderSearch(query)),
    run('commons', () => commonsSearch(query)),
  ]);
  return { query, sections: sections.filter((s) => s.items.length).map((s) => ({ ...s, items: decorateItems(s.items) })), errors };
}

/** Detaljene med nedlastingstilstand og om filmen kan lastes ned (aldri YouTube). */
export async function freeDetail(source: string, id: string): Promise<FreeDetail> {
  const d = await freeDetailRaw(source, id);
  const downloadable = d.source !== 'youtube' && (d.play?.kind === 'file' || (d.kind === 'series' && !!d.episodes?.length));
  return decorateDetail({ ...d, kind: d.kind ?? 'film', downloadable });
}

/** Detaljene rett fra kilden (lisensregelen gjelder). Brukes også av nedlastingen. */
export async function freeDetailRaw(source: string, id: string): Promise<FreeDetail> {
  if (!FREE_SOURCES.includes(source as FreeSource)) throw new HttpError(404, 'Ukjent kilde');
  if (!sourcesOn().has(source as FreeSource)) throw new HttpError(404, `${SOURCE_LABEL[source as FreeSource]} er slått av`);
  switch (source as FreeSource) {
    case 'archive':
      return archiveDetail(id);
    case 'youtube':
      return youtubeDetail(id, apiKey());
    case 'blender':
      return blenderDetail(id);
    case 'commons':
      return commonsDetail(id);
  }
}

/** Admin: «Test kildene» – ett lite kall per kilde, med svartid. */
export async function testSources(): Promise<{ source: FreeSource; label: string; ok: boolean; ms: number; count: number; error: string | null }[]> {
  clearFreeCache();
  const one = async (source: FreeSource, fn: () => Promise<number>) => {
    const t = Date.now();
    try {
      const count = await fn();
      return { source, label: SOURCE_LABEL[source], ok: true, ms: Date.now() - t, count, error: null };
    } catch (e) {
      return { source, label: SOURCE_LABEL[source], ok: false, ms: Date.now() - t, count: 0, error: errorText(e) };
    }
  };
  return Promise.all([
    one('archive', async () => (await archiveList('feature_films', 20)).length),
    one('youtube', async () => {
      const r = await youtubeList(apiKey());
      if (!r.items.length && r.errors.length) throw new Error(r.errors.map((e) => e.message).join(' · '));
      return r.items.length;
    }),
    one('blender', async () => {
      const n = (await blenderList()).filter((x) => x.thumbUrl).length;
      if (!n) throw new Error('Fant ingen av Blender-filmene på Wikimedia Commons');
      return n;
    }),
    one('commons', async () => (await commonsList()).length),
  ]);
}

let lastPrune = 0;
function pruneSometimes() {
  if (Date.now() - lastPrune < 24 * 3600_000) return;
  lastPrune = Date.now();
  pruneFreeCache();
}

/** Sjekk av innstillingene (PATCH /api/settings). */
export function validateFreePatch(patch: Record<string, unknown>) {
  const out = { ...patch };
  if (patch.freeFilmsEnabled !== undefined && typeof patch.freeFilmsEnabled !== 'boolean') throw badRequest('freeFilmsEnabled må være true eller false');
  if (patch.freeFilmsVisibility !== undefined && patch.freeFilmsVisibility !== 'admins' && patch.freeFilmsVisibility !== 'all') throw badRequest('Ugyldig verdi for hvem som ser Gratis filmer');
  if (patch.freeFilmsSources !== undefined) {
    const v = patch.freeFilmsSources;
    if (!Array.isArray(v) || v.some((x) => !FREE_SOURCES.includes(x as FreeSource))) throw badRequest('Ukjent kilde for Gratis filmer');
    out.freeFilmsSources = FREE_SOURCES.filter((x) => v.includes(x));
  }
  if (patch.youtubeApiKey !== undefined) {
    if (typeof patch.youtubeApiKey !== 'string') throw badRequest('YouTube API-nøkkelen må være tekst');
    const k = patch.youtubeApiKey.trim();
    if (k && !/^•+$/.test(k) && !/^[A-Za-z0-9_-]{20,60}$/.test(k)) throw badRequest('Det ser ikke ut som en YouTube API-nøkkel');
    out.youtubeApiKey = k;
  }
  delete out.youtubeHasKey;
  for (const k of ['freeMoviesFolder', 'freeShowsFolder'] as const) {
    if (patch[k] === undefined) continue;
    if (typeof patch[k] !== 'string' || (patch[k] as string).length > 1000) throw badRequest('Ugyldig mappe');
    out[k] = (patch[k] as string).trim();
  }
  if (patch.freeDownloadConcurrency !== undefined && patch.freeDownloadConcurrency !== 1 && patch.freeDownloadConcurrency !== 2) throw badRequest('Samtidige nedlastinger må være 1 eller 2');
  if (patch.freeDownloadMaxGb !== undefined) {
    const n = Number(patch.freeDownloadMaxGb);
    if (!Number.isFinite(n) || n < 1 || n > 500) throw badRequest('Største fil må være mellom 1 og 500 GB');
    out.freeDownloadMaxGb = Math.round(n);
  }
  return out;
}

/** Rotnivå: sjekker innstillingene og tømmer bufferen når kildene eller nøkkelen endres. */
async function freeHooksPlugin(app: FastifyInstance) {
  app.addHook('preValidation', async (req) => {
    if (req.method === 'PATCH' && req.url.split('?')[0] === '/api/settings' && req.user?.isAdmin && req.body && typeof req.body === 'object') {
      req.body = validateFreePatch(req.body as Record<string, unknown>);
    }
  });
  // Nedlastinger som var i kø eller i gang da serveren stoppet, fortsetter
  resumeFreeDownloads();
  onSettingsChange((changed) => {
    if (changed.includes('youtubeApiKey') || changed.includes('freeFilmsSources')) {
      try {
        clearFreeCache();
      } catch {
        /* ikke viktig */
      }
    }
  });
}
(freeHooksPlugin as any)[Symbol.for('skip-override')] = true;
export default freeHooksPlugin;
