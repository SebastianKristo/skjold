/**
 * Skanner lydbok- og e-bokmappene på serveren og leser metadata.
 *
 * Lydbøker: én mappe per bok (eller én .m4b-fil rett i mappa). Undermapper som «CD 1», «Disk 2» hører til boka over.
 * Tittel, forfatter, oppleser, serie, kapitler og omslag leses fra taggene med music-metadata. Mangler noe, brukes
 * mappenavnene («Forfatter/Serie/Tittel») og filene reader.txt (oppleser) og desc.txt (omtale), som i Audiobookshelf.
 *
 * E-bøker: .epub (tittel, forfatter, språk, serie og omslag fra OPF), .pdf og .cbz (tegneserier, ComicInfo.xml).
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, posix, sep } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { parseFile } from 'music-metadata';
import { ZipFile } from './zip.js';
import type { AudioBook, BookChapter, BookPart, EBook, EBookFormat } from './types.js';

export const AUDIO_EXT: Record<string, string> = { '.m4b': 'audio/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' };
export const EBOOK_EXT: Record<string, EBookFormat> = { '.epub': 'epub', '.pdf': 'pdf', '.cbz': 'cbz' };
const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const COVER_NAME = /^(cover|folder|front|omslag|forside)\.(jpe?g|png|webp)$/i;
/** Undermapper som er en del av boka over (CD 1, Disk 2, Del 3). */
const DISC_DIR = /^(cd|dis[ck]|del|part)[\s._-]*\d+$/i;

export const sortNatural = (a: string, b: string) => a.localeCompare(b, 'nb', { numeric: true, sensitivity: 'base' });
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);
export const audioBookId = (key: string) => `l${hash(`lydbok:${key}`)}`;
export const eBookId = (rel: string) => `e${hash(`ebok:${rel}`)}`;

interface FileInfo { rel: string; size: number; mtimeMs: number }

/** Alle filer under roten (relative stier med /). Skjulte filer og mapper hoppes over. */
export async function walk(root: string, rel = '', depth = 0): Promise<FileInfo[]> {
  if (depth > 8) return [];
  const out: FileInfo[] = [];
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(join(root, rel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name.startsWith('@')) continue; // .DS_Store, @eaDir (Synology)
    const r = rel ? `${rel}/${e.name}` : e.name;
    // Symbolske lenker følges bare når de peker inn i samme mappe.
    if (e.isSymbolicLink()) {
      const [real, realRoot] = await Promise.all([realpath(join(root, r)).catch(() => ''), realpath(root).catch(() => '')]);
      if (!real || !realRoot || (real !== realRoot && !real.startsWith(realRoot + sep))) continue;
    }
    if (e.isDirectory() || (e.isSymbolicLink() && (await stat(join(root, r)).catch(() => null))?.isDirectory())) {
      out.push(...(await walk(root, r, depth + 1)));
    } else {
      const st = await stat(join(root, r)).catch(() => null);
      if (st?.isFile()) out.push({ rel: r, size: st.size, mtimeMs: Math.round(st.mtimeMs) });
    }
  }
  return out;
}

/** «Forfatter - Tittel» eller «Tittel» fra et fil- eller mappenavn. */
export function titleFromName(name: string): { title: string; author?: string } {
  const clean = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = /^(.+?)\s+[-–]\s+(.+)$/.exec(clean);
  return m ? { author: m[1].trim(), title: m[2].trim() } : { title: clean };
}

/** «Serie #2», «Serie, bok 2» eller «Serie 2» → navn og nummer. */
export function parseSeries(v?: string): { series?: string; index?: number } {
  if (!v) return {};
  const m = /^(.*?)[\s,]*(?:#|bok|book|nr\.?|vol\.?)\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(v.trim());
  if (m && m[1]) return { series: m[1].trim(), index: Number(m[2].replace(',', '.')) };
  return { series: v.trim() };
}

const first = <T>(v: T | T[] | undefined | null): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined);
const str = (v: unknown): string | undefined => {
  if (v == null) return undefined;
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim() || undefined;
  if (Array.isArray(v)) return str(v[0]);
  if (typeof v === 'object' && v) {
    const o = v as Record<string, unknown>;
    return str(o['#text'] ?? o.text ?? o.value);
  }
  return undefined;
};

/** Finn en egen tagg (ID3 TXXX, iTunes ----, Vorbis) på navn, f.eks. «narrator» eller «series». */
function nativeTag(native: Record<string, { id: string; value: unknown }[]>, re: RegExp): string | undefined {
  for (const tags of Object.values(native)) {
    for (const t of tags) {
      const id = t.id.replace(/^(TXXX:|----:com\.apple\.iTunes:)/i, '');
      if (re.test(id)) {
        const v = str(t.value);
        if (v) return v;
      }
    }
  }
  return undefined;
}

const readSmall = (p: string) => readFile(p, 'utf8').then((s) => s.trim().slice(0, 4000) || undefined, () => undefined);

/**
 * Les én lydbok. `files` er sortert og ligger under `root`. `coverDir` er der omslag fra taggene lagres.
 */
export async function readAudioBook(root: string, key: string, files: FileInfo[], coverDir: string, addedAt: string): Promise<AudioBook> {
  const id = audioBookId(key);
  const parts: BookPart[] = [];
  const chapters: BookChapter[] = [];
  let at = 0;
  let firstMeta: Awaited<ReturnType<typeof parseFile>> | null = null;
  let embeddedCover: { data: Uint8Array; format: string } | undefined;
  for (const [i, f] of files.entries()) {
    const ext = extname(f.rel).toLowerCase();
    let meta: Awaited<ReturnType<typeof parseFile>> | null = null;
    try {
      meta = await parseFile(join(root, f.rel), { duration: true, includeChapters: true, skipCovers: i > 0 });
    } catch {
      meta = null; // ødelagt fil: tas med uten tagger
    }
    if (i === 0) firstMeta = meta;
    if (!embeddedCover && meta?.common.picture?.length) embeddedCover = meta.common.picture[0];
    const dur = Number(meta?.format.duration ?? 0) || 0;
    const title = meta?.common.title ?? titleFromName(basename(f.rel)).title;
    parts.push({ index: i, title, durationSec: dur, startSec: at, mime: AUDIO_EXT[ext] ?? 'application/octet-stream', ext: ext === '.m4b' ? 'm4a' : ext.slice(1), file: f.rel });
    const own = meta?.format.chapters ?? [];
    if (own.length) {
      own.forEach((c, j) => {
        const start = c.start / (c.timeScale ?? 1);
        const next = own[j + 1];
        const end = c.end != null ? c.end / (c.timeScale ?? 1) : next ? next.start / (next.timeScale ?? 1) : dur;
        chapters.push({ title: c.title || `Kapittel ${chapters.length + 1}`, startSec: at + start, endSec: at + Math.min(end || dur, dur || end) });
      });
    } else if (files.length > 1) {
      chapters.push({ title, startSec: at, endSec: at + dur });
    }
    at += dur;
  }
  const c = (firstMeta?.common ?? {}) as Record<string, any>;
  const native = (firstMeta?.native ?? {}) as Record<string, { id: string; value: unknown }[]>;
  // Filer rett i roten er én bok hver; ellers er nøkkelen mappa til boka («Forfatter/Serie/Tittel»).
  const rootFile = key === files[0].rel;
  const bookDir = rootFile ? '' : key;
  const segs = bookDir ? bookDir.split('/') : [];
  const fromName = titleFromName(rootFile ? basename(key) : segs[segs.length - 1]);
  const folderAuthor = segs.length >= 2 ? segs[0] : undefined;
  const folderSeries = segs.length >= 3 ? segs[1] : undefined;
  const title = c.album || (files.length === 1 ? c.title : undefined) || fromName.title;
  const series = parseSeries(nativeTag(native, /^(series|serie|mvnm|©mvn|grp1)$/i) ?? c.movement ?? c.grouping ?? folderSeries);
  const seriesIndex = Number(nativeTag(native, /^(series[-_ ]?part|series[-_ ]?index|mvin|©mvi)$/i) ?? c.movementNumber ?? NaN);
  const fromFolder = !rootFile;
  const narrator = nativeTag(native, /narrat|^©nrt$|reader|oppleser/i) ?? first(c.composers as string[] | undefined) ?? first(c.composer as string | string[] | undefined)
    ?? (fromFolder ? await readSmall(join(root, bookDir, 'reader.txt')) : undefined);
  const description = first(c.description as string[] | undefined) ?? str(first(c.comment as unknown[] | undefined))
    ?? (fromFolder ? await readSmall(join(root, bookDir, 'desc.txt')) : undefined);

  // Omslag: et bilde i mappa først (det er som regel størst), ellers bildet i taggene.
  let cover: string | undefined;
  if (fromFolder) {
    const imgs = (await readdir(join(root, bookDir)).catch(() => [] as string[])).filter((n) => IMAGE.test(n)).sort(sortNatural);
    const pick = imgs.find((n) => COVER_NAME.test(n)) ?? (imgs.length === 1 ? imgs[0] : undefined);
    if (pick) cover = `fil:${bookDir}/${pick}`;
  }
  if (!cover && embeddedCover) {
    const ext = /png/.test(embeddedCover.format) ? 'png' : /webp/.test(embeddedCover.format) ? 'webp' : 'jpg';
    const name = `${id}.${ext}`;
    await writeFile(join(coverDir, name), embeddedCover.data).then(() => { cover = `ut:${name}`; }, () => undefined);
  }

  return {
    id, kind: 'lydbok', source: 'lokal',
    title: String(title),
    author: c.albumartist || c.artist || fromName.author || folderAuthor,
    narrator: narrator || undefined,
    series: series.series,
    seriesIndex: Number.isFinite(seriesIndex) ? seriesIndex : series.index,
    description,
    language: first(c.language as string | string[] | undefined),
    year: Number(c.year) || undefined,
    genre: first(c.genre as string[] | undefined),
    durationSec: at,
    parts,
    chapters: chapters.length ? chapters : [{ title: String(title), startSec: 0, endSec: at }],
    cover,
    addedAt,
  };
}

/**
 * Del lydbokmappa opp i bøker: filene i samme mappe er én bok (undermapper som «CD 1» hører til mappa over).
 * Filer rett i roten er én bok hver.
 */
export function groupAudioFiles(files: FileInfo[]): Map<string, FileInfo[]> {
  const groups = new Map<string, FileInfo[]>();
  for (const f of files) {
    if (!AUDIO_EXT[extname(f.rel).toLowerCase()]) continue;
    let dir = posix.dirname(f.rel);
    if (dir !== '.' && DISC_DIR.test(posix.basename(dir))) dir = posix.dirname(dir);
    const key = dir === '.' ? f.rel : dir;
    const g = groups.get(key) ?? [];
    g.push(f);
    groups.set(key, g);
  }
  for (const g of groups.values()) g.sort((a, b) => sortNatural(a.rel, b.rel));
  return groups;
}

export const signature = (files: FileInfo[]) => hash(files.map((f) => `${f.rel}|${f.size}|${f.mtimeMs}`).join('\n'));

// ---------- e-bøker ----------
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', removeNSPrefix: true, processEntities: true, htmlEntities: true });
const arr = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

export interface OpfInfo { title?: string; author?: string; language?: string; description?: string; series?: string; seriesIndex?: number; coverHref?: string }

/** Les metadata fra en EPUB sin OPF-fil. `coverHref` er stien til omslaget i arkivet. */
export function parseOpf(opfXml: string, opfPath: string): OpfInfo {
  const doc = xml.parse(opfXml) as Record<string, any>;
  const pkg = doc.package ?? {};
  const md = pkg.metadata ?? {};
  const metas = arr(md.meta) as Record<string, any>[];
  const items = arr(pkg.manifest?.item) as Record<string, any>[];
  const metaName = (n: string) => metas.find((m) => m['@name'] === n)?.['@content'] as string | undefined;
  let coverItem = items.find((i) => String(i['@properties'] ?? '').split(/\s+/).includes('cover-image'));
  const coverId = metaName('cover');
  if (!coverItem && coverId) coverItem = items.find((i) => i['@id'] === coverId);
  if (!coverItem) coverItem = items.find((i) => /cover/i.test(String(i['@id'] ?? '')) && /^image\//.test(String(i['@media-type'] ?? '')));
  const base = posix.dirname(opfPath);
  const href = coverItem?.['@href'] ? decodeURIComponent(String(coverItem['@href'])) : undefined;
  const collection = metas.find((m) => m['@property'] === 'belongs-to-collection');
  const series = metaName('calibre:series') ?? str(collection);
  const idx = Number(metaName('calibre:series_index') ?? metas.find((m) => m['@property'] === 'group-position')?.['#text']);
  const creators = arr(md.creator).map(str).filter(Boolean) as string[];
  return {
    title: str(md.title),
    author: creators.length ? creators.join(', ') : undefined,
    language: str(md.language),
    description: str(md.description)?.replace(/<[^>]+>/g, '').trim(),
    series: series || undefined,
    seriesIndex: Number.isFinite(idx) ? idx : undefined,
    coverHref: href ? (base === '.' ? href : posix.normalize(`${base}/${href}`)) : undefined,
  };
}

async function saveCover(coverDir: string, id: string, name: string, data: Buffer): Promise<string | undefined> {
  const ext = (/\.(png|webp|gif)$/i.exec(name)?.[1] ?? 'jpg').toLowerCase();
  const file = `${id}.${ext}`;
  return writeFile(join(coverDir, file), data).then(() => `ut:${file}`, () => undefined);
}

export async function readEBook(root: string, f: FileInfo, coverDir: string, addedAt: string): Promise<EBook> {
  const ext = extname(f.rel).toLowerCase();
  const format = EBOOK_EXT[ext]!;
  const id = eBookId(f.rel);
  const fromName = titleFromName(basename(f.rel));
  const segs = posix.dirname(f.rel).split('/').filter((s) => s && s !== '.');
  const book: EBook = {
    id, kind: 'ebok', source: 'lokal', format, title: fromName.title, author: fromName.author ?? segs[0],
    sizeBytes: f.size, file: f.rel, addedAt,
  };
  if (format === 'pdf') return book;
  let zip: ZipFile | null = null;
  try {
    zip = await ZipFile.open(join(root, f.rel));
    if (format === 'epub') {
      const container = await zip.readText('META-INF/container.xml');
      const opfPath = container ? str((xml.parse(container) as any)?.container?.rootfiles?.rootfile?.['@full-path'] ?? arr((xml.parse(container) as any)?.container?.rootfiles?.rootfile)[0]?.['@full-path']) : undefined;
      const opf = opfPath ? await zip.readText(opfPath) : null;
      if (opf && opfPath) {
        const info = parseOpf(opf, opfPath);
        Object.assign(book, {
          title: info.title ?? book.title, author: info.author ?? book.author, language: info.language,
          description: info.description, series: info.series, seriesIndex: info.seriesIndex,
        });
        const entry = info.coverHref ? zip.find(info.coverHref) : undefined;
        if (entry) book.cover = await saveCover(coverDir, id, entry.name, await zip.read(entry));
      }
    } else {
      const pages = zip.entries.filter((e) => IMAGE.test(e.name) && !e.name.startsWith('__MACOSX/')).map((e) => e.name).sort(sortNatural);
      book.pages = pages;
      book.pageCount = pages.length;
      const ci = await zip.readText('ComicInfo.xml');
      if (ci) {
        const c = (xml.parse(ci) as any)?.ComicInfo ?? {};
        if (str(c.Title)) book.title = str(c.Title)!;
        if (str(c.Writer)) book.author = str(c.Writer);
        if (str(c.Series)) book.series = str(c.Series);
        if (Number.isFinite(Number(c.Number))) book.seriesIndex = Number(c.Number);
        if (str(c.LanguageISO)) book.language = str(c.LanguageISO);
        if (str(c.Summary)) book.description = str(c.Summary);
      }
      const entry = pages[0] ? zip.find(pages[0]) : undefined;
      if (entry) book.cover = await saveCover(coverDir, id, entry.name, await zip.read(entry));
    }
  } catch {
    // ødelagt arkiv: boka vises med navnet fra fila
  } finally {
    await zip?.close().catch(() => undefined);
  }
  return book;
}
