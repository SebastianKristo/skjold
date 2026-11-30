/**
 * Wikimedia Commons: kortfilmer og dokumentarer med fri lisens, via MediaWiki-API-et
 * (https://commons.wikimedia.org/w/api.php). Lisensen og opphavspersonen leses fra `extmetadata` og vises alltid.
 * Avspilling: en av Commons sine ferdige omkodinger (helst MP4 eller VP9 i 720p–1080p), ellers originalfilen.
 */
import { cached, TTL } from './cache.js';
import { getJson } from './http.js';
import { licenceFromName } from './licence.js';
import { htmlToText, norm } from './text.js';
import { SOURCE_LABEL, type FreeDetail, type FreeItem, type PlayInfo } from './types.js';
import { HttpError } from '../util/misc.js';

const NAME = SOURCE_LABEL.commons;
export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const META_FIELDS = 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|DateTimeOriginal|ObjectName|AttributionRequired|Categories';

/** Søkene bak raden «Kortfilmer og dokumentarer» (CirrusSearch-syntaks). Rediger fritt. */
export const COMMONS_QUERIES = ['filetype:video documentary film -trailer', 'filetype:video "short film" -trailer'];
/** Kortere videoer enn dette er klipp, ikke filmer. */
export const COMMONS_MIN_SECONDS = 4 * 60;

interface ExtMeta {
  [k: string]: { value?: unknown } | undefined;
}
export interface CommonsInfo {
  url?: string;
  descriptionurl?: string;
  thumburl?: string;
  mime?: string;
  mediatype?: string;
  size?: number;
  width?: number;
  height?: number;
  duration?: number;
  extmetadata?: ExtMeta;
  derivatives?: CommonsDerivative[];
}
export interface CommonsDerivative {
  src: string;
  type?: string;
  transcodekey?: string;
  width?: number;
  height?: number;
}
export interface CommonsPage {
  title: string;
  index?: number;
  missing?: boolean;
  imageinfo?: CommonsInfo[];
  videoinfo?: CommonsInfo[];
}

const meta = (info: CommonsInfo, k: string) => info.extmetadata?.[k]?.value;
const fileName = (title: string) => title.replace(/^(File|Fil):/i, '');
export const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;

/** Commons-side → kort. null hvis det ikke er en video med fri lisens. */
export function commonsPageToItem(page: CommonsPage, opts: { minSeconds?: number } = {}): FreeItem | null {
  const info = page.videoinfo?.[0] ?? page.imageinfo?.[0];
  if (!info || page.missing) return null;
  if ((info.mediatype ?? '').toUpperCase() !== 'VIDEO' && !/^video\//.test(info.mime ?? '')) return null;
  const duration = typeof info.duration === 'number' ? Math.round(info.duration) : null;
  if (opts.minSeconds && (duration == null || duration < opts.minSeconds)) return null;
  const licence = licenceFromName(meta(info, 'LicenseShortName'), meta(info, 'LicenseUrl'));
  if (!licence) return null;
  const file = fileName(page.title);
  const objectName = htmlToText(meta(info, 'ObjectName'), 200);
  const title = objectName ?? file.replace(/\.(webm|ogv|ogg|mp4|mpg|mpeg)$/i, '').replace(/_/g, ' ');
  const date = htmlToText(meta(info, 'DateTimeOriginal'), 100);
  const year = date ? Number(/\b(1[89]\d\d|20\d\d)\b/.exec(date)?.[1]) || null : null;
  const artist = htmlToText(meta(info, 'Artist'), 200);
  return {
    id: `commons:${file}`,
    source: 'commons',
    sourceId: file,
    title,
    year,
    overview: htmlToText(meta(info, 'ImageDescription')),
    runtime: duration,
    posterUrl: null,
    thumbUrl: info.thumburl ?? null,
    licence,
    attribution: artist,
    sourceUrl: info.descriptionurl ?? commonsPage(file),
    sourceLabel: NAME,
  };
}

function derivativeScore(d: CommonsDerivative): number {
  const t = (d.type ?? '').toLowerCase();
  let s = t.startsWith('video/mp4') ? 100 : t.includes('vp9') ? 80 : t.startsWith('video/webm') ? 60 : t.startsWith('video/ogg') ? 40 : 0;
  if (!s) return 0;
  const h = d.height ?? 0;
  // 720p–1080p er best; større filer er tunge å strømme, mindre ser dårlig ut
  if (h >= 700 && h <= 1100) s += 10 + h / 1000;
  else if (h > 1100) s += 2;
  else s += h / 1000;
  return s;
}

/** Velg hva nettleseren skal spille: beste omkoding, ellers originalfilen. */
export function pickCommonsSource(info: CommonsInfo): { url: string; mime: string | null; width: number | null; height: number | null } | null {
  let best: CommonsDerivative | null = null;
  let bestScore = 0;
  for (const d of info.derivatives ?? []) {
    if (!d?.src || /\.(m3u8|mpd)(\?|$)/i.test(d.src)) continue;
    const s = derivativeScore(d);
    if (s > bestScore) (best = d), (bestScore = s);
  }
  if (best) return { url: best.src, mime: best.type?.split(';')[0]?.trim() ?? null, width: best.width ?? null, height: best.height ?? null };
  if (info.url) return { url: info.url, mime: info.mime ?? null, width: info.width ?? null, height: info.height ?? null };
  return null;
}

function queryUrl(params: Record<string, string>): string {
  const sp = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
  return `${COMMONS_API}?${sp.toString()}`;
}

async function search(q: string, limit: number, minSeconds: number): Promise<FreeItem[]> {
  const r = await getJson<{ query?: { pages?: CommonsPage[] } }>(
    queryUrl({
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: q,
      gsrlimit: String(limit),
      prop: 'imageinfo',
      iiprop: 'url|size|mime|mediatype|extmetadata',
      iiurlwidth: '640',
      iiextmetadatafilter: META_FIELDS,
      iiextmetadatalanguage: 'nb',
    }),
    NAME,
  );
  const pages = [...(r.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return pages.map((p) => commonsPageToItem(p, { minSeconds })).filter((x): x is FreeItem => !!x);
}

/** Raden «Kortfilmer og dokumentarer» (Commons-delen). */
export async function commonsList(): Promise<FreeItem[]> {
  return cached('commons:list', TTL.rows, async () => {
    const lists = await Promise.all(COMMONS_QUERIES.map((q) => search(q, 30, COMMONS_MIN_SECONDS)));
    const seen = new Set<string>();
    return lists.flat().filter((it) => !seen.has(it.id) && seen.add(it.id));
  });
}

export async function commonsSearch(text: string): Promise<FreeItem[]> {
  // Bare ord: CirrusSearch-operatorer fra brukeren tas bort
  const words = text.normalize('NFKC').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!norm(words)) return [];
  return cached(`commons:search:${words.toLowerCase()}`, TTL.search, () => search(`filetype:video ${words}`, 30, 60));
}

/** Slår opp filer (opptil 50) med navn. Brukes av Blender-raden. Kart fra filnavn til side. */
export async function commonsLookup(files: string[], withDerivatives = false): Promise<Map<string, CommonsPage>> {
  const out = new Map<string, CommonsPage>();
  if (!files.length) return out;
  const titles = files.map((f) => `File:${f}`).join('|');
  const r = await getJson<{ query?: { pages?: CommonsPage[]; normalized?: { from: string; to: string }[] } }>(
    queryUrl(
      withDerivatives
        ? { titles, prop: 'videoinfo', viprop: 'url|size|mime|mediatype|extmetadata|derivatives', viurlwidth: '1280', viextmetadatafilter: META_FIELDS, viextmetadatalanguage: 'nb' }
        : { titles, prop: 'imageinfo', iiprop: 'url|size|mime|mediatype|extmetadata', iiurlwidth: '640', iiextmetadatafilter: META_FIELDS, iiextmetadatalanguage: 'nb' },
    ),
    NAME,
  );
  const back = new Map((r.query?.normalized ?? []).map((n) => [n.to, n.from]));
  for (const p of r.query?.pages ?? []) {
    if (p.missing) continue;
    const asked = back.get(p.title) ?? p.title;
    out.set(fileName(asked).replace(/_/g, ' '), p);
    out.set(fileName(p.title).replace(/_/g, ' '), p);
  }
  return out;
}

export async function commonsDetail(file: string): Promise<FreeDetail> {
  const name = file.replace(/^(File|Fil):/i, '').trim();
  if (!name || name.length > 240 || /[#<>[\]|{}]/.test(name)) throw new HttpError(400, 'Ugyldig filnavn');
  return cached(`commons:detail:${name}`, TTL.detail, async () => {
    const page = (await commonsLookup([name], true)).get(name.replace(/_/g, ' '));
    const item = page ? commonsPageToItem(page) : null;
    if (!page || !item) throw new HttpError(404, 'Fant ikke videoen på Wikimedia Commons');
    const src = pickCommonsSource(page.videoinfo?.[0] ?? page.imageinfo?.[0] ?? {});
    const play: PlayInfo | null = src ? { kind: 'file', url: src.url, mime: src.mime, width: src.width, height: src.height, sizeBytes: null } : null;
    return { ...item, play, tags: [] };
  });
}
