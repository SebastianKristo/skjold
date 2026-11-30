/**
 * Audiobookshelf som ekstra kilde for lydbøker og e-bøker (valgfritt). Bygger på Audiobookshelf sitt API
 * (https://www.audiobookshelf.org): biblioteket, kapitlene og lydfilene hentes derfra med et API-token.
 * Lyd, omslag og e-bøker går via Skjold Musikk-serveren, så appene aldri ser tokenet.
 */
import { parseSeries } from './scan.js';
import type { AudioBook, BookChapter, BookPart, EBook, EBookFormat } from './types.js';

type FetchLike = typeof fetch;

export interface AbsUpstream { url: string; headers: Record<string, string> }

/** Id-en vi gir en bok fra Audiobookshelf. */
export const absId = (itemId: string) => `abs_${itemId}`;
export const isAbsId = (id: string) => /^abs_[\w-]+$/.test(id);
const itemOf = (id: string) => id.slice(4);

const EXT_MIME: Record<string, string> = { m4b: 'audio/mp4', m4a: 'audio/mp4', mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg' };

export class Audiobookshelf {
  readonly base: string;
  constructor(url: string, private token: string, private fetchImpl: FetchLike = fetch) {
    this.base = url.trim().replace(/\/+$/, '');
  }

  private async get<T>(path: string): Promise<T> {
    const res = await this.fetchImpl(`${this.base}${path}`, { headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 401 || res.status === 403) throw new Error('Audiobookshelf godtok ikke API-tokenet');
    if (!res.ok) throw new Error(`Audiobookshelf svarte ${res.status}`);
    return (await res.json()) as T;
  }

  upstream(path: string): AbsUpstream {
    return { url: `${this.base}${path}`, headers: { Authorization: `Bearer ${this.token}` } };
  }

  /** Alle bøker i bibliotekene med lydbøker. En bok med både lyd og e-bok havner i begge listene. */
  async library(): Promise<{ audiobooks: AudioBook[]; ebooks: EBook[] }> {
    const { libraries = [] } = await this.get<{ libraries?: { id: string; mediaType?: string }[] }>('/api/libraries');
    const audiobooks: AudioBook[] = [];
    const ebooks: EBook[] = [];
    for (const lib of libraries.filter((l) => (l.mediaType ?? 'book') === 'book')) {
      for (let page = 0; page < 200; page++) {
        const r = await this.get<{ results?: any[]; total?: number }>(`/api/libraries/${encodeURIComponent(lib.id)}/items?limit=200&page=${page}&minified=1`);
        const results = r.results ?? [];
        for (const it of results) {
          const m = it.media ?? {};
          const md = m.metadata ?? {};
          const series = parseSeries(md.seriesName);
          const common = {
            title: String(md.title ?? 'Uten tittel'),
            author: md.authorName || undefined,
            series: series.series,
            seriesIndex: series.index,
            description: md.description || undefined,
            language: md.language || undefined,
            cover: m.coverPath ? 'abs' : undefined,
            addedAt: it.addedAt ? new Date(it.addedAt).toISOString() : new Date(0).toISOString(),
          };
          if ((m.numTracks ?? m.numAudioFiles ?? 0) > 0 || (m.duration ?? 0) > 0) {
            audiobooks.push({
              ...common, id: absId(it.id), kind: 'lydbok', source: 'audiobookshelf', narrator: md.narratorName || undefined,
              year: Number(md.publishedYear) || undefined, genre: md.genres?.[0], durationSec: Number(m.duration ?? 0), parts: [], chapters: [], partial: true,
            });
          }
          const fmt = String(m.ebookFormat ?? m.ebookFile?.ebookFormat ?? '').toLowerCase();
          if (fmt === 'epub' || fmt === 'pdf' || fmt === 'cbz') {
            ebooks.push({ ...common, id: absId(it.id), kind: 'ebok', source: 'audiobookshelf', format: fmt as EBookFormat, sizeBytes: Number(m.ebookFile?.metadata?.size ?? 0) });
          }
        }
        if (!results.length || (page + 1) * 200 >= (r.total ?? 0)) break;
      }
    }
    return { audiobooks, ebooks };
  }

  /** Én lydbok med lydfilene og kapitlene. */
  async audiobook(id: string, summary?: AudioBook): Promise<AudioBook> {
    const it = await this.get<any>(`/api/items/${encodeURIComponent(itemOf(id))}?expanded=1`);
    const m = it.media ?? {};
    const md = m.metadata ?? {};
    const tracks = (m.tracks ?? []) as any[];
    const parts: BookPart[] = tracks.map((t, i) => {
      const ext = String(t.metadata?.ext ?? '').replace(/^\./, '').toLowerCase() || 'mp3';
      const ino = String(t.contentUrl ?? '').split('/').pop() || String(t.ino ?? '');
      return {
        index: i, title: t.title || t.metadata?.filename || `Del ${i + 1}`, durationSec: Number(t.duration ?? 0), startSec: Number(t.startOffset ?? 0),
        mime: t.mimeType || EXT_MIME[ext] || 'audio/mpeg', ext: ext === 'm4b' ? 'm4a' : ext, absIno: ino,
      };
    });
    const durationSec = Number(m.duration ?? parts.reduce((n, p) => n + p.durationSec, 0));
    const chapters: BookChapter[] = ((m.chapters ?? []) as any[]).map((c) => ({ title: String(c.title ?? ''), startSec: Number(c.start ?? 0), endSec: Number(c.end ?? 0) }));
    const series = parseSeries(md.seriesName ?? (md.series?.[0] ? `${md.series[0].name}${md.series[0].sequence ? ` #${md.series[0].sequence}` : ''}` : undefined));
    return {
      id, kind: 'lydbok', source: 'audiobookshelf',
      title: String(md.title ?? summary?.title ?? 'Uten tittel'),
      author: md.authorName ?? md.authors?.map((a: { name: string }) => a.name).join(', ') ?? summary?.author,
      narrator: md.narratorName ?? md.narrators?.join(', ') ?? summary?.narrator,
      series: series.series, seriesIndex: series.index,
      description: md.description || undefined, language: md.language || undefined, year: Number(md.publishedYear) || undefined, genre: md.genres?.[0],
      durationSec,
      parts,
      chapters: chapters.length ? chapters : parts.map((p) => ({ title: p.title, startSec: p.startSec, endSec: p.startSec + p.durationSec })),
      cover: m.coverPath ? 'abs' : summary?.cover,
      addedAt: summary?.addedAt ?? (it.addedAt ? new Date(it.addedAt).toISOString() : new Date(0).toISOString()),
    };
  }

  partStream(id: string, ino: string) { return this.upstream(`/api/items/${encodeURIComponent(itemOf(id))}/file/${encodeURIComponent(ino)}`); }
  cover(id: string) { return this.upstream(`/api/items/${encodeURIComponent(itemOf(id))}/cover`); }
  ebook(id: string) { return this.upstream(`/api/items/${encodeURIComponent(itemOf(id))}/ebook`); }

  /** Svarer serveren, og godtar den tokenet? */
  async test(): Promise<{ ok: boolean; libraries: number; error?: string }> {
    try {
      const { libraries = [] } = await this.get<{ libraries?: unknown[] }>('/api/libraries');
      return { ok: true, libraries: libraries.length };
    } catch (err) {
      return { ok: false, libraries: 0, error: (err as Error).message };
    }
  }
}
