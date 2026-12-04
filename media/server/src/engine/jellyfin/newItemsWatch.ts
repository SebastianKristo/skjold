/**
 * Vakt for nytt innhold i Jellyfin-modus: «Nylig lagt til» skal oppdateres uansett hvem som la noe til.
 *
 * Telleren i libraryChanges.ts økte bare når en skanning Skjold selv følger med på (scanTracker.ts) ble ferdig. Det
 * Jellyfin legger til på egen hånd – sanntidsovervåkingen, Sonarr/Radarr som ber Jellyfin oppdatere, Jellyfins egne
 * planlagte skanninger – ble aldri meldt, og nye serier dukket ikke opp på Hjem før siden ble lastet på nytt.
 *
 * Vakten spør Jellyfin hvert 30. sekund, én billig spørring per bibliotek: nyeste film/serie/episode etter
 * `DateCreated` (`Limit=1`) og antallet (`TotalRecordCount`). Endrer noe seg siden sist, hentes det som er nytt
 * (for en kort norsk tekst), sjangrene og «Anbefalt» lages på nytt, og telleren øker – så web, Apple og Android
 * laster Hjem og biblioteksidene på nytt i stillhet.
 *
 * Første runde er bare utgangspunktet. Er Jellyfin ikke klar (eller Skjold kjører den innebygde motoren), står
 * vakten stille uten å logge noe. Den startes fra admin/index.ts – aldri av seg selv i testene.
 */
import { markLibraryChanged, onLibraryChanged } from '../../libraryChanges.js';
import { engineActive, engineState } from '../state.js';
import { getTarget, jf } from './client.js';
import { virtualFolders, type VirtualFolder } from './items.js';
import type { Dto } from './map.js';
import { foundShort, toFound, type FoundItem } from './scanTracker.js';

/** Kan endres i testene. */
export const newItemsTiming = {
  intervalMs: 30_000,
  /** Så lenge det ventes på at «Anbefalt» lages på nytt før klientene får beskjed. */
  rowsWaitMs: 20_000,
};

/** Det vakten husker om et bibliotek: antallet og det nyeste elementet. */
export interface LibMark {
  count: number;
  newestId: string | null;
  newestAt: string | null;
}

export interface NewItemsChange {
  libraryId: string;
  name: string;
  /** Nye titler (filmer, nye serier og episoder i serier som fantes fra før). 0 når noe bare ble fjernet. */
  added: number;
  removed: number;
  found: FoundItem[];
}

const TYPES = 'Movie,Series,Episode';
const marks = new Map<string, LibMark>();

// ───────────── Rene hjelpere (testet)

/** Har biblioteket endret seg siden sist? */
export function changed(prev: LibMark, next: LibMark): boolean {
  return prev.count !== next.count || prev.newestId !== next.newestId;
}

/**
 * Titlene i det som er nytt: nye serier med navnet sitt (episodene deres telles ikke for seg), filmer, og episoder i
 * serier som fantes fra før («The Blacklist S11 E3»).
 */
export function newTitles(found: FoundItem[], seriesIds: Map<string, string | null>): string[] {
  const newSeries = new Set(found.filter((f) => f.type === 'Series').map((f) => f.id));
  const out: string[] = [];
  for (const f of found) {
    if (f.type === 'Episode' && newSeries.has(seriesIds.get(f.id) ?? '')) continue;
    out.push(f.type === 'Series' ? f.name : foundShort(f));
  }
  return [...new Set(out)];
}

/** «Serier: 1 ny (Severance)», «Filmer: 2 nye (Dune (2021), Arrival (2016))», «Filmer: 1 fjernet». */
export function changeSummary(c: Pick<NewItemsChange, 'name' | 'added' | 'removed'>, titles: string[]): string | null {
  if (c.added > 0) {
    const names = titles.slice(0, 2);
    const list = names.length ? ` (${names.join(', ')}${c.added > names.length ? ' …' : ''})` : '';
    return `${c.name}: ${c.added} ${c.added === 1 ? 'ny' : 'nye'}${list}`;
  }
  if (c.removed > 0) return `${c.name}: ${c.removed} fjernet`;
  return null;
}

// ───────────── Spørringene

const mediaLibs = (vfs: VirtualFolder[]) => vfs.filter((v) => v.CollectionType === 'movies' || v.CollectionType === 'tvshows' || !v.CollectionType);

/** Nyeste element og antallet i ett bibliotek. null = Jellyfin svarte ikke. */
async function readMark(libraryId: string): Promise<LibMark | null> {
  try {
    const r = await jf<{ Items: Dto[]; TotalRecordCount: number }>('GET', '/Items', {
      query: {
        parentId: libraryId, recursive: true, includeItemTypes: TYPES, isMissing: false, sortBy: 'DateCreated,SortName', sortOrder: 'Descending',
        limit: 1, fields: 'DateCreated', enableTotalRecordCount: true, enableImages: false, enableUserData: false,
      },
      timeoutMs: 15_000,
    });
    const d = r?.Items?.[0];
    if (typeof r?.TotalRecordCount !== 'number') return null;
    return { count: r.TotalRecordCount, newestId: d?.Id ? String(d.Id) : null, newestAt: d?.DateCreated ? String(d.DateCreated) : null };
  } catch {
    return null;
  }
}

/** Det som er lagt til etter forrige nyeste (Jellyfins MinDateCreated tar med det forrige også, så det trekkes fra). */
async function readNew(libraryId: string, prev: LibMark): Promise<{ found: FoundItem[]; seriesIds: Map<string, string | null> }> {
  if (!prev.newestAt) return { found: [], seriesIds: new Map() };
  try {
    const r = await jf<{ Items: Dto[] }>('GET', '/Items', {
      query: {
        parentId: libraryId, recursive: true, includeItemTypes: TYPES, isMissing: false, sortBy: 'DateCreated,SortName', sortOrder: 'Descending',
        limit: 50, minDateCreated: prev.newestAt, enableTotalRecordCount: false, enableImages: false, enableUserData: false,
      },
      timeoutMs: 15_000,
    });
    const items = (r?.Items ?? []).filter((d) => String(d.Id) !== prev.newestId);
    return { found: items.map(toFound), seriesIds: new Map(items.map((d) => [String(d.Id), d.SeriesId ? String(d.SeriesId) : null])) };
  } catch {
    return { found: [], seriesIds: new Map() };
  }
}

// ───────────── Runden

/** Klar til å spørre: Jellyfin-modus, motoren svarer og har en adresse. */
function ready(): boolean {
  return engineActive() && engineState.ready && !!getTarget();
}

/**
 * Én runde. `quiet`: bare nytt utgangspunkt (noen andre har nettopp meldt fra, f.eks. skanningen). Svarer med det som
 * ble meldt, tom liste når ingenting endret seg, eller null når Jellyfin ikke er klar. Eksportert for testene.
 */
export async function checkNewItems(opts: { quiet?: boolean } = {}): Promise<NewItemsChange[] | null> {
  if (!ready()) return null;
  const vfs = await virtualFolders(true).catch(() => null);
  if (!vfs) return null;
  const libs = mediaLibs(vfs);
  const ids = new Set(libs.map((l) => l.ItemId));
  for (const id of [...marks.keys()]) if (!ids.has(id)) marks.delete(id);

  const out: NewItemsChange[] = [];
  const titles: string[][] = [];
  for (const lib of libs) {
    const next = await readMark(lib.ItemId);
    if (!next) continue;
    const prev = marks.get(lib.ItemId);
    marks.set(lib.ItemId, next);
    // Første gang (eller nytt bibliotek): bare utgangspunktet
    if (!prev || opts.quiet || !changed(prev, next)) continue;
    const { found, seriesIds } = next.newestId !== prev.newestId ? await readNew(lib.ItemId, prev) : { found: [], seriesIds: new Map() };
    const t = newTitles(found, seriesIds);
    const grew = next.count - prev.count;
    // Titlene når de finnes (en ny serie med ti episoder er «1 ny»), ellers økningen i antall («lagt til» eldre enn sist)
    const added = t.length || Math.max(grew, 0);
    out.push({ libraryId: lib.ItemId, name: lib.Name, added, removed: !added && grew < 0 ? -grew : 0, found });
    titles.push(t);
  }
  if (!out.length) return out;

  const summary = out.map((c, i) => changeSummary(c, titles[i]!)).filter(Boolean).join(' · ') || null;
  if (out.some((c) => c.added > 0)) console.log(`[nytt i biblioteket] ${summary}`);
  // Sjangrene og «Anbefalt» lages på nytt før klientene får beskjed, så de ikke henter de gamle radene
  const { refreshRowsFor } = await import('../../libraryRows.js');
  const { forgetGenres } = await import('./browse.js');
  forgetGenres();
  await Promise.race([refreshRowsFor('j:'), new Promise((r) => setTimeout(r, newItemsTiming.rowsWaitMs).unref())]).catch(() => undefined);
  marking = true;
  try {
    markLibraryChanged(summary);
  } finally {
    marking = false;
  }
  return out;
}

// ───────────── Tidtakeren

let marking = false;
let chain: Promise<unknown> = Promise.resolve();
let queued = 0;
let timer: NodeJS.Timeout | null = null;
let unsubscribe: (() => void) | null = null;

/** Rundene går etter hverandre (aldri to samtidig). */
function enqueue(quiet: boolean): Promise<unknown> {
  queued++;
  const p = chain.then(() => checkNewItems({ quiet })).finally(() => queued--);
  chain = p.catch((e) => console.warn(`[nytt i biblioteket] ${String(e?.message ?? e)}`));
  return chain;
}

/** Kalles én gang ved oppstart (admin/index.ts). */
export function startNewItemsWatch() {
  if (timer) return;
  timer = setInterval(() => {
    if (queued === 0) void enqueue(false);
  }, newItemsTiming.intervalMs);
  timer.unref();
  // Første runde lager utgangspunktet
  setTimeout(() => void enqueue(false), 5_000).unref();
  // En skanning Skjold fulgte med på har allerede meldt fra: bare nytt utgangspunkt, så det ikke meldes to ganger
  unsubscribe = onLibraryChanged(() => {
    if (!marking) void enqueue(true);
  });
}

/** For testene. */
export function resetNewItemsWatch() {
  marks.clear();
  if (timer) clearInterval(timer);
  timer = null;
  unsubscribe?.();
  unsubscribe = null;
}
