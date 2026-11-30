/**
 * Internet Archive (archive.org): spillefilmer i offentlig eiendom fra de kuraterte samlingene.
 *  - Lister og søk: advancedsearch-API-et (https://archive.org/advancedsearch.php, JSON).
 *  - Detaljer og avspilling: metadata-API-et (https://archive.org/metadata/<id>). Vi velger én fil som nettleseren
 *    kan spille (helst H.264 i .mp4) og spiller den rett fra archive.org (støtter Range, trenger ikke CORS).
 *  - Bilde: https://archive.org/services/img/<id>.
 * Lisensregelen står i licence.ts (archiveLicence) og curated.ts (freeArchiveLicence: kuraterte serier og klassikere).
 * Serier: poster med episodemønster i tittelen, eller som passer en kuratert serie, vises som én serie
 * (`sourceId` «serie:<nøkkel>»). En post med mange episodefiler vises som en serie i detaljene.
 */
import { cached, TTL } from './cache.js';
import { getJson } from './http.js';
import { CURATED_ARCHIVE_COLLECTIONS } from './licence.js';
import {
  allArchiveCollections,
  classicFor,
  classifyArchiveDoc,
  CLASSICS,
  CURATED_SERIES,
  curatedSeriesFor,
  docYear,
  freeArchiveLicence,
  numberEpisodes,
  parseEpisode,
  rankScore,
  type CuratedSeries,
  type ParsedEpisode,
} from './curated.js';
import { first, htmlToText, norm, parseDuration } from './text.js';
import { SOURCE_LABEL, type FreeDetail, type FreeEpisode, type FreeItem, type Licence, type PlayInfo } from './types.js';
import { HttpError } from '../util/misc.js';

const NAME = SOURCE_LABEL.archive;
export const ARCHIVE_BASE = 'https://archive.org';
const FIELDS = ['identifier', 'title', 'year', 'date', 'description', 'licenseurl', 'runtime', 'collection', 'downloads', 'subject', 'avg_rating', 'num_reviews'];

export interface ArchiveDoc {
  identifier: string;
  title?: unknown;
  year?: unknown;
  date?: unknown;
  description?: unknown;
  licenseurl?: unknown;
  runtime?: unknown;
  collection?: unknown;
  downloads?: unknown;
  subject?: unknown;
  avg_rating?: unknown;
  num_reviews?: unknown;
}

export interface ArchiveFile {
  name: string;
  format?: string;
  size?: string | number;
  length?: string | number;
  height?: string | number;
  width?: string | number;
  source?: string;
  title?: string;
}

/** Gyldig Archive-identifikator (bokstaver, tall, . _ -). */
export const isArchiveId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id);

export const archiveImage = (id: string) => `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`;
export const archivePage = (id: string) => `${ARCHIVE_BASE}/details/${encodeURIComponent(id)}`;
export const archiveFileUrl = (id: string, name: string) =>
  `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;

/**
 * Lager spørringen til advancedsearch: alltid filmer, alltid bare de kuraterte samlingene (eller samlingene vi selv
 * oppgir i `collections` – aldri noe brukeren skriver).
 */
export function buildArchiveQuery(opts: { collection?: string; collections?: string[]; text?: string }): string {
  const cols = opts.collection ? [opts.collection] : opts.collections?.length ? opts.collections : [...CURATED_ARCHIVE_COLLECTIONS];
  const parts = ['mediatype:(movies)', `collection:(${cols.join(' OR ')})`];
  if (opts.text) {
    // Bare ord og tall – brukeren skal ikke kunne skrive egne Lucene-uttrykk (og slik slippe ut av samlingene)
    const words = opts.text
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w && !/^(and|or|not)$/i.test(w))
      .slice(0, 8);
    if (words.length) parts.unshift(`(${words.map((w) => `title:(${w.replace(/['-]/g, ' ').trim()})`).join(' AND ')})`);
  }
  return parts.join(' AND ');
}

export function archiveSearchUrl(q: string, rows = 60): string {
  const sp = new URLSearchParams();
  sp.set('q', q);
  for (const f of FIELDS) sp.append('fl[]', f);
  sp.append('sort[]', 'downloads desc');
  sp.set('rows', String(rows));
  sp.set('page', '1');
  sp.set('output', 'json');
  return `${ARCHIVE_BASE}/advancedsearch.php?${sp.toString()}`;
}

function docToItem(d: ArchiveDoc, licence: Licence): FreeItem {
  return {
    id: `archive:${d.identifier}`,
    source: 'archive',
    sourceId: d.identifier,
    title: first(d.title) ?? d.identifier,
    year: docYear(d),
    overview: htmlToText(d.description, 600),
    runtime: parseDuration(first(d.runtime)),
    posterUrl: archiveImage(d.identifier),
    thumbUrl: null,
    licence,
    attribution: null,
    sourceUrl: archivePage(d.identifier),
    sourceLabel: NAME,
    kind: 'film',
  };
}

/** Adressen til et søk hos Internet Archive (for «Åpne hos Internet Archive» på en serie). */
const archiveSearchPage = (words: string) => `${ARCHIVE_BASE}/search?query=${encodeURIComponent(words)}`;

/** Kortet for en serie (fra den første episoden vi fant). */
function seriesCard(key: string, title: string, curated: CuratedSeries | null, from: FreeItem): FreeItem {
  return {
    id: `archive:serie:${key}`,
    source: 'archive',
    sourceId: `serie:${key}`,
    title: curated?.title ?? title,
    year: curated?.years[0] ?? from.year,
    overview: curated?.overview ?? null,
    runtime: null,
    posterUrl: from.posterUrl,
    thumbUrl: null,
    licence: from.licence,
    attribution: null,
    sourceUrl: archiveSearchPage(curated ? curated.words.join(' ') : title),
    sourceLabel: NAME,
    kind: 'series',
  };
}

/**
 * Søkeresultat → kort. Poster som ikke består lisensregelen tas bort. Episoder av samme serie blir ett seriekort
 * (`group`, standard).
 */
export function archiveDocsToItems(docs: ArchiveDoc[], opts: { group?: boolean } = {}): FreeItem[] {
  const out: FreeItem[] = [];
  const seen = new Set<string>();
  const series = new Set<string>();
  for (const d of docs) {
    if (!d || typeof d.identifier !== 'string' || !isArchiveId(d.identifier) || seen.has(d.identifier)) continue;
    const licence = freeArchiveLicence(d);
    if (!licence) continue;
    seen.add(d.identifier);
    const film = docToItem(d, licence);
    if (opts.group !== false) {
      const c = classifyArchiveDoc(d);
      if (c.kind === 'episode') {
        if (series.has(c.seriesKey)) continue;
        series.add(c.seriesKey);
        out.push(seriesCard(c.seriesKey, c.seriesTitle, c.curated, film));
        continue;
      }
    }
    out.push(film);
  }
  return out;
}

/** Sorter etter nedlastinger og vurderinger (forslagene). */
export function rankDocs(docs: ArchiveDoc[]): ArchiveDoc[] {
  return docs
    .map((d, i) => ({ d, i, score: rankScore(d.downloads, d.avg_rating, d.num_reviews) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.d);
}

export async function archiveList(collection: string, rows = 60): Promise<FreeItem[]> {
  return cached(`archive:list:${collection}:${rows}`, TTL.rows, async () => {
    const r = await getJson<{ response?: { docs?: ArchiveDoc[] } }>(archiveSearchUrl(buildArchiveQuery({ collection }), rows), NAME);
    return archiveDocsToItems(r?.response?.docs ?? []);
  });
}

export async function archiveSearch(text: string, rows = 40): Promise<FreeItem[]> {
  const q = buildArchiveQuery({ text });
  return cached(`archive:search:${q}`, TTL.search, async () => {
    const r = await getJson<{ response?: { docs?: ArchiveDoc[] } }>(archiveSearchUrl(q, rows), NAME);
    return archiveDocsToItems(r?.response?.docs ?? []);
  });
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Poeng per filformat: høyere = bedre i nettleseren. 0 = ikke spillbar. */
function formatScore(f: ArchiveFile): number {
  const name = f.name.toLowerCase();
  const format = (f.format ?? '').toLowerCase();
  if (name.endsWith('.mp4') || name.endsWith('.m4v')) {
    if (/^h\.264( hd| ia)?$/.test(format)) return 100;
    if (format === 'mpeg4' || format === 'h.264 mpeg4') return 90;
    if (/512kb/.test(format) || /_512kb\.mp4$/.test(name)) return 60;
    return 80;
  }
  if (name.endsWith('.webm')) return 50;
  if (name.endsWith('.ogv') || format === 'ogg video') return 40;
  return 0;
}

const MIME: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg' };

/**
 * Velg filen nettleseren skal spille: H.264/.mp4 foran .webm foran .ogv; innenfor samme format den største.
 * Trailere, prøver og bittesmå filer hoppes over. null = ingen spillbar fil.
 */
export function pickPlayableFile(files: ArchiveFile[]): (ArchiveFile & { mime: string; score: number }) | null {
  let best: (ArchiveFile & { mime: string; score: number }) | null = null;
  for (const f of files ?? []) {
    if (!f || typeof f.name !== 'string') continue;
    if (/(trailer|sample|preview|teaser)/i.test(f.name)) continue;
    const score = formatScore(f);
    if (!score) continue;
    const size = num(f.size);
    if (size != null && size < 5 * 1024 * 1024) continue;
    const ext = f.name.toLowerCase().split('.').pop()!;
    const cand = { ...f, mime: MIME[ext] ?? 'video/mp4', score };
    if (!best || score > best.score || (score === best.score && (size ?? 0) > (num(best.size) ?? 0))) best = cand;
  }
  return best;
}

interface MetadataResponse {
  metadata?: ArchiveDoc & { mediatype?: unknown };
  files?: ArchiveFile[];
}

/** Rå metadata for en post (bufret). */
function archiveMetadata(id: string): Promise<MetadataResponse> {
  if (!isArchiveId(id)) return Promise.reject(new HttpError(400, 'Ugyldig id'));
  return cached(`archive:meta:${id}`, TTL.detail, async () => {
    const r = await getJson<MetadataResponse>(`${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`, NAME);
    if (!r?.metadata || first(r.metadata.mediatype) !== 'movies') throw new HttpError(404, 'Fant ikke filmen hos Internet Archive');
    // Bare det vi trenger lagres
    return { metadata: r.metadata, files: (r.files ?? []).map((f) => ({ name: f.name, format: f.format, size: f.size, length: f.length, height: f.height, width: f.width, title: f.title })) };
  });
}

function playFor(id: string, files: ArchiveFile[]): PlayInfo | null {
  const file = pickPlayableFile(files);
  return file ? { kind: 'file', url: archiveFileUrl(id, file.name), mime: file.mime, width: num(file.width), height: num(file.height), sizeBytes: num(file.size) } : null;
}

/** Bare avspillingen, uten lisensregelen. For filmer der lisensen er kjent fra før (Blender sine åpne filmer). */
export async function archivePlay(id: string): Promise<PlayInfo | null> {
  const r = await archiveMetadata(id);
  return playFor(id, r.files ?? []);
}

const subjectsOf = (md: ArchiveDoc) =>
  (Array.isArray(md.subject) ? md.subject : typeof md.subject === 'string' ? md.subject.split(/[;,]/) : [])
    .map((x) => String(x).trim())
    .filter((x) => x && x.length < 40)
    .slice(0, 8);

const fileStem = (name: string) =>
  name
    .replace(/\.[^./]+$/, '')
    .replace(/(_512kb|\.ia|_hd|_edit|_access)$/i, '')
    .toLowerCase();
const displayName = (name: string) =>
  (name.split('/').pop() ?? name)
    .replace(/\.[^.]+$/, '')
    .replace(/(_512kb|\.ia|_hd|_edit|_access)$/i, '')
    .replace(/[_]+/g, ' ')
    .trim();

export interface FileEpisode {
  file: ArchiveFile & { mime: string; score: number };
  title: string;
  parsed: ParsedEpisode | null;
}

/**
 * Er dette en post med mange episoder (én fil per episode)? Filene grupperes etter navn (samme episode finnes ofte i
 * flere formater), og den beste filen i hver gruppe velges. Minst tre episoder, og enten en kuratert serie
 * (`seriesHint`) eller episodemønster i minst halvparten av navnene. «Part 1/2» og «Reel» er deler av en film.
 * null = en film.
 */
export function episodesFromFiles(files: ArchiveFile[], seriesHint = false): FileEpisode[] | null {
  const groups = new Map<string, ArchiveFile[]>();
  for (const f of files ?? []) {
    if (!f || typeof f.name !== 'string' || f.name.startsWith('__ia_')) continue;
    const k = fileStem(f.name);
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const eps: FileEpisode[] = [];
  for (const list of groups.values()) {
    const best = pickPlayableFile(list);
    if (!best) continue;
    const title = (list.find((f) => typeof f.title === 'string' && f.title.trim())?.title ?? displayName(best.name)).trim();
    eps.push({ file: best, title, parsed: parseEpisode(displayName(best.name)) ?? parseEpisode(title) });
  }
  if (eps.length < 3) return null;
  if (eps.some((e) => /\b(part|reel|del|cd)\s*\d/i.test(e.title)) && !seriesHint) return null;
  const parsedCount = eps.filter((e) => e.parsed).length;
  if (!seriesHint && parsedCount < eps.length / 2) return null;
  return eps;
}

/** Tittelen på en episode uten serienavnet foran («Superman – The Mechanical Monsters (1941)» → «The Mechanical Monsters»). */
export function episodeTitle(title: string, seriesWords: string[], parsed: ParsedEpisode | null): string {
  if (parsed?.title) return parsed.title;
  let t = title.replace(/\((1[89]\d\d|20\d\d)\)/g, ' ');
  if (seriesWords.length) {
    const re = new RegExp(`^\\W*${seriesWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\W_]+')}(?:'s)?[\\W_]*`, 'i');
    const stripped = t.replace(re, '');
    if (stripped.trim()) t = stripped;
  }
  return t.replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '').trim() || title.trim();
}

/** Er dette en episode av en serie? Gir serienøkkelen («superman-fleischer», «auto-flash-gordon») eller null. */
export function seriesKeyOf(md: ArchiveDoc): string | null {
  const c = classifyArchiveDoc(md);
  return c.kind === 'episode' ? c.seriesKey : null;
}

export async function archiveDetail(id: string): Promise<FreeDetail> {
  if (id.startsWith('serie:')) return archiveSeriesDetail(id.slice(6));
  const r = await archiveMetadata(id);
  const md = r.metadata!;
  const licence = freeArchiveLicence(md);
  // Samme regel som i listene: ikke kuratert, nyere uten lisens o.l. vises ikke
  if (!licence) throw new HttpError(404, 'Denne filmen er ikke en del av Gratis filmer');
  const file = pickPlayableFile(r.files ?? []);
  const curated = curatedSeriesFor(md);
  const multi = episodesFromFiles(r.files ?? [], !!curated);
  const base: FreeDetail = {
    id: `archive:${id}`,
    source: 'archive',
    sourceId: id,
    title: first(md.title) ?? id,
    year: docYear(md),
    overview: htmlToText(md.description),
    runtime: parseDuration(file?.length) ?? parseDuration(first(md.runtime)),
    posterUrl: archiveImage(id),
    thumbUrl: null,
    licence,
    attribution: null,
    sourceUrl: archivePage(id),
    sourceLabel: NAME,
    kind: 'film',
    play: playFor(id, r.files ?? []),
    tags: subjectsOf(md),
  };
  if (multi) {
    const numbered = numberEpisodes(multi.map((e) => ({ value: e, parsed: e.parsed, year: null, title: e.title })));
    const words = norm(base.title).split(' ').filter(Boolean).slice(0, 3);
    return {
      ...base,
      kind: 'series',
      runtime: null,
      play: null,
      episodes: numbered.map(({ value: e, season, episode }) => ({
        id: `${id}/${e.file.name}`,
        season,
        episode,
        title: episodeTitle(e.title, words, e.parsed),
        year: base.year,
        runtime: parseDuration(e.file.length),
        itemId: id,
        file: e.file.name,
        play: { kind: 'file', url: archiveFileUrl(id, e.file.name), mime: e.file.mime, width: num(e.file.width), height: num(e.file.height), sizeBytes: num(e.file.size) },
        thumbUrl: null,
        licence,
        sourceUrl: archivePage(id),
      })),
    };
  }
  // En enkelt episode av en serie: detaljene sier hvilken serie den hører til
  const key = seriesKeyOf(md);
  return key ? { ...base, seriesId: `archive:serie:${key}` } : base;
}

// ───────────── serier fra mange poster

/** Spørringen bak en serie: kuraterte serier har egne ord og samlinger, andre søkes opp etter tittelen. */
export function seriesQuery(key: string): { query: string; curated: CuratedSeries | null; words: string[] } | null {
  const cur = CURATED_SERIES.find((s) => s.slug === key) ?? null;
  if (cur) return { query: buildArchiveQuery({ text: cur.words.join(' '), collections: [...CURATED_ARCHIVE_COLLECTIONS, ...cur.collections] }), curated: cur, words: cur.words };
  if (!/^auto-[a-z0-9æøå]+(-[a-z0-9æøå]+)*$/.test(key)) return null;
  const words = key.slice(5).split('-');
  return { query: buildArchiveQuery({ text: words.join(' ') }), curated: null, words };
}

/** Episodene i en serie fra søketreff (rene data – testes). Lisensregelen gjelder hver episode. */
export function seriesEpisodesFromDocs(key: string, docs: ArchiveDoc[], words: string[]): FreeEpisode[] {
  const picked: { value: FreeEpisode; parsed: ParsedEpisode | null; year: number | null; title: string }[] = [];
  const seen = new Set<string>();
  for (const d of docs) {
    if (!d || typeof d.identifier !== 'string' || !isArchiveId(d.identifier)) continue;
    const licence = freeArchiveLicence(d);
    if (!licence) continue;
    const c = classifyArchiveDoc(d);
    if (c.kind !== 'episode' || c.seriesKey !== key) continue;
    const raw = first(d.title) ?? d.identifier;
    const title = episodeTitle(raw, words, c.parsed);
    // Samme episode lastet opp flere ganger: den med flest nedlastinger (søket er sortert slik) vinner
    const dedupe = c.parsed ? `${c.parsed.season ?? 1}:${c.parsed.episode}` : norm(title);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const year = docYear(d);
    picked.push({
      value: {
        id: d.identifier,
        season: 1,
        episode: 0,
        title,
        year,
        runtime: parseDuration(first(d.runtime)),
        itemId: d.identifier,
        file: null,
        play: null,
        thumbUrl: archiveImage(d.identifier),
        licence,
        sourceUrl: archivePage(d.identifier),
      },
      parsed: c.parsed,
      year,
      title,
    });
  }
  return numberEpisodes(picked).map(({ value, season, episode }) => ({ ...value, season, episode }));
}

export async function archiveSeriesDetail(key: string): Promise<FreeDetail> {
  const q = seriesQuery(key);
  if (!q) throw new HttpError(404, 'Fant ikke serien');
  const docs = await cached(`archive:series:${key}`, TTL.detail, async () => {
    const r = await getJson<{ response?: { docs?: ArchiveDoc[] } }>(archiveSearchUrl(q.query, 200), NAME);
    return r?.response?.docs ?? [];
  });
  const episodes = seriesEpisodesFromDocs(key, docs, q.words);
  if (!episodes.length) throw new HttpError(404, 'Fant ingen episoder av serien');
  const firstEp = episodes[0]!;
  const title = q.curated?.title ?? (docs.map((d) => classifyArchiveDoc(d)).find((c) => c.kind === 'episode' && c.seriesKey === key) as { seriesTitle?: string } | undefined)?.seriesTitle ?? key;
  const years = episodes.map((e) => e.year).filter((y): y is number => y != null);
  return {
    id: `archive:serie:${key}`,
    source: 'archive',
    sourceId: `serie:${key}`,
    title,
    year: q.curated?.years[0] ?? (years.length ? Math.min(...years) : null),
    overview: q.curated ? `${q.curated.overview}\n\n${q.curated.note}` : null,
    runtime: null,
    posterUrl: archiveImage(firstEp.itemId),
    thumbUrl: null,
    licence: firstEp.licence,
    attribution: null,
    sourceUrl: archiveSearchPage(q.words.join(' ')),
    sourceLabel: NAME,
    kind: 'series',
    play: null,
    tags: q.curated ? ['Serie', 'Kuratert'] : ['Serie'],
    episodes,
  };
}

/** Raden «Serier og tegnefilmer»: de kuraterte seriene som har episoder hos Internet Archive. */
export async function archiveCuratedSeries(): Promise<FreeItem[]> {
  const res = await Promise.allSettled(CURATED_SERIES.map((s) => archiveSeriesDetail(s.slug)));
  const items = res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!items.length && res.length && res.every((r) => r.status === 'rejected')) {
    const err = (res.find((r) => r.status === 'rejected' && !(r.reason instanceof HttpError && r.reason.statusCode === 404)) as PromiseRejectedResult | undefined)?.reason;
    if (err) throw err;
  }
  return items.map(({ play: _p, tags: _t, episodes: _e, ...it }) => ({ ...it, overview: it.overview?.split('\n\n')[0] ?? null }));
}

// ───────────── forslag

/** «Populært å laste ned»: de mest nedlastede i de kuraterte samlingene, rangert etter nedlastinger og vurderinger. */
export async function archivePopular(rows = 60): Promise<FreeItem[]> {
  return cached(`archive:popular:${rows}`, TTL.rows, async () => {
    const r = await getJson<{ response?: { docs?: ArchiveDoc[] } }>(archiveSearchUrl(buildArchiveQuery({}), rows), NAME);
    return archiveDocsToItems(rankDocs(r?.response?.docs ?? []));
  });
}

/** Spørringen bak «Kjente klassikere»: alle titlene i én spørring (fraser i anførselstegn, bare tegn vi styrer). */
export function classicsQuery(): string {
  const phrase = (t: string) => `title:("${t.replace(/["\\]/g, ' ').trim()}")`;
  const titles = CLASSICS.flatMap((c) => [c.title, ...(c.aka ?? [])]).map(phrase);
  return `(${titles.join(' OR ')}) AND mediatype:(movies) AND collection:(${allArchiveCollections().join(' OR ')})`;
}

/** Velg den beste posten for hver klassiker (tittel og år passer, lisensregelen godtar den). Rekkefølge: rangering. */
export function pickClassics(docs: ArchiveDoc[]): FreeItem[] {
  const chosen = new Map<string, ArchiveDoc>();
  for (const d of rankDocs(docs)) {
    const c = classicFor(d);
    if (!c || chosen.has(c.title) || !freeArchiveLicence(d)) continue;
    chosen.set(c.title, d);
  }
  return archiveDocsToItems([...chosen.values()], { group: false });
}

export async function archiveClassics(): Promise<FreeItem[]> {
  return cached('archive:classics', TTL.rows, async () => {
    const r = await getJson<{ response?: { docs?: ArchiveDoc[] } }>(archiveSearchUrl(classicsQuery(), 300), NAME);
    return pickClassics(r?.response?.docs ?? []);
  });
}
