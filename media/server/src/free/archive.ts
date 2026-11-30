/**
 * Internet Archive (archive.org): spillefilmer i offentlig eiendom fra de kuraterte samlingene.
 *  - Lister og søk: advancedsearch-API-et (https://archive.org/advancedsearch.php, JSON).
 *  - Detaljer og avspilling: metadata-API-et (https://archive.org/metadata/<id>). Vi velger én fil som nettleseren
 *    kan spille (helst H.264 i .mp4) og spiller den rett fra archive.org (støtter Range, trenger ikke CORS).
 *  - Bilde: https://archive.org/services/img/<id>.
 * Lisensregelen står i licence.ts (archiveLicence).
 */
import { cached, TTL } from './cache.js';
import { getJson } from './http.js';
import { archiveLicence, CURATED_ARCHIVE_COLLECTIONS } from './licence.js';
import { first, htmlToText, parseDuration } from './text.js';
import { SOURCE_LABEL, type FreeDetail, type FreeItem, type PlayInfo } from './types.js';
import { yearOf } from './licence.js';
import { HttpError } from '../util/misc.js';

const NAME = SOURCE_LABEL.archive;
export const ARCHIVE_BASE = 'https://archive.org';
const FIELDS = ['identifier', 'title', 'year', 'date', 'description', 'licenseurl', 'runtime', 'collection', 'downloads', 'subject'];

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
}

export interface ArchiveFile {
  name: string;
  format?: string;
  size?: string | number;
  length?: string | number;
  height?: string | number;
  width?: string | number;
  source?: string;
}

/** Gyldig Archive-identifikator (bokstaver, tall, . _ -). */
export const isArchiveId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id);

export const archiveImage = (id: string) => `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`;
export const archivePage = (id: string) => `${ARCHIVE_BASE}/details/${encodeURIComponent(id)}`;
export const archiveFileUrl = (id: string, name: string) =>
  `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;

/** Lager spørringen til advancedsearch: alltid filmer, alltid bare de kuraterte samlingene. */
export function buildArchiveQuery(opts: { collection?: string; text?: string }): string {
  const cols = opts.collection ? [opts.collection] : [...CURATED_ARCHIVE_COLLECTIONS];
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

/** Søkeresultat → kort. Poster som ikke består lisensregelen tas bort. */
export function archiveDocsToItems(docs: ArchiveDoc[]): FreeItem[] {
  const out: FreeItem[] = [];
  const seen = new Set<string>();
  for (const d of docs) {
    if (!d || typeof d.identifier !== 'string' || !isArchiveId(d.identifier) || seen.has(d.identifier)) continue;
    const licence = archiveLicence(d);
    if (!licence) continue;
    seen.add(d.identifier);
    out.push({
      id: `archive:${d.identifier}`,
      source: 'archive',
      sourceId: d.identifier,
      title: first(d.title) ?? d.identifier,
      year: yearOf(d),
      overview: htmlToText(d.description, 600),
      runtime: parseDuration(first(d.runtime)),
      posterUrl: archiveImage(d.identifier),
      thumbUrl: null,
      licence,
      attribution: null,
      sourceUrl: archivePage(d.identifier),
      sourceLabel: NAME,
    });
  }
  return out;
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
    return { metadata: r.metadata, files: (r.files ?? []).map((f) => ({ name: f.name, format: f.format, size: f.size, length: f.length, height: f.height, width: f.width })) };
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

export async function archiveDetail(id: string): Promise<FreeDetail> {
  const r = await archiveMetadata(id);
  const md = r.metadata!;
  const licence = archiveLicence(md);
  // Samme regel som i listene: ikke kuratert, nyere uten lisens o.l. vises ikke
  if (!licence) throw new HttpError(404, 'Denne filmen er ikke en del av Gratis filmer');
  const file = pickPlayableFile(r.files ?? []);
  const subjects = (Array.isArray(md.subject) ? md.subject : typeof md.subject === 'string' ? md.subject.split(/[;,]/) : [])
    .map((s) => String(s).trim())
    .filter((s) => s && s.length < 40)
    .slice(0, 8);
  return {
    id: `archive:${id}`,
    source: 'archive',
    sourceId: id,
    title: first(md.title) ?? id,
    year: yearOf(md),
    overview: htmlToText(md.description),
    runtime: parseDuration(file?.length) ?? parseDuration(first(md.runtime)),
    posterUrl: archiveImage(id),
    thumbUrl: null,
    licence,
    attribution: null,
    sourceUrl: archivePage(id),
    sourceLabel: NAME,
    play: playFor(id, r.files ?? []),
    tags: subjects,
  };
}
