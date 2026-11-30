import { Platform } from 'react-native';
import { api } from './api';
import { player } from './player';
import type { AudioBook, BookChapter, BookProgress, EBook, Track } from './types';

/** Hastighetene i spilleren for lydbøker. */
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export const formatRate = (r: number) => `${r.toLocaleString('nb-NO', { maximumFractionDigits: 2 })}×`;

/** Omslaget til en bok (samme vei som album: <Cover coverId=…>). */
export const bookCover = (b: { id: string; hasCover: boolean }) => (b.hasCover ? `bok:${b.id}` : undefined);

/** Hver fil i en lydbok blir en «sang» i køen. Kapitlene og plassen gjelder hele boka. */
export function bookTracks(b: AudioBook & { parts: NonNullable<AudioBook['parts']>; chapters: NonNullable<AudioBook['chapters']> }): Track[] {
  return b.parts.map((p) => ({
    id: `bok:${b.id}:${p.index}`,
    sourceId: 'bok',
    title: b.parts.length > 1 ? p.title : b.title,
    artist: b.author ?? 'Lydbok',
    album: b.title,
    durationMs: Math.round(p.durationSec * 1000),
    coverId: bookCover(b),
    book: { id: b.id, part: p.index, startSec: p.startSec, durationSec: b.durationSec, chapters: b.chapters },
  }));
}

/** Delen og plassen i delen for et sted i boka (sekunder fra starten). */
export function locate(tracks: Track[], sec: number): { index: number; offset: number } {
  let index = 0;
  tracks.forEach((t, i) => { if (t.book && t.book.startSec <= sec + 0.01) index = i; });
  const start = tracks[index]?.book?.startSec ?? 0;
  return { index, offset: Math.max(0, sec - start) };
}

/** Kapittelet som spilles ved et sted i boka. */
export function chapterAt(chapters: BookChapter[], sec: number): { chapter: BookChapter; index: number } | null {
  if (!chapters.length) return null;
  let index = 0;
  chapters.forEach((c, i) => { if (c.startSec <= sec + 0.25) index = i; });
  return { chapter: chapters[index]!, index };
}

/** Spill en lydbok fra der du slapp (eller fra `atSec`). */
export async function playBook(id: string, atSec?: number) {
  const b = await api.audiobook(id);
  const tracks = bookTracks(b);
  const from = atSec ?? (b.progress && !b.progress.completed ? b.progress.positionSec ?? 0 : 0);
  const { index, offset } = locate(tracks, from);
  if (offset > 3) tracks[index]!.book!.resumeSec = offset;
  await player.playList(tracks, index, { context: `bok:${id}` });
  player.applyBookRate();
}

/** «2 t 14 min» / «14 min». */
export function formatHours(sec?: number) {
  if (!sec || sec < 1) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} t ${m} min` : `${Math.max(1, m)} min`;
}

/** «1:02:03» eller «2:03». */
export function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function progressText(b: { durationSec?: number }, p?: BookProgress | null) {
  if (!p) return '';
  if (p.completed) return 'Ferdig';
  if (b.durationSec && p.positionSec != null) return `${formatHours(b.durationSec - p.positionSec)} igjen`;
  return `${Math.round(p.percent * 100)} % lest`;
}

/** Les en e-bok: i appen på web (iframe), i nettleservinduet på iPhone og Android. PDF åpnes direkte. */
export async function openReader(b: EBook) {
  if (b.format === 'pdf') {
    // Merk at du har åpnet den, så den havner under «Fortsett å lese».
    if (!b.progress) api.bookProgress(b.id, { percent: 0.01 }).catch(() => undefined);
    const url = api.ebookFileUrl(b.id);
    if (Platform.OS === 'web') return void window.open(url, '_blank');
    const WebBrowser = await import('expo-web-browser');
    return void WebBrowser.openBrowserAsync(url);
  }
  if (Platform.OS === 'web') {
    const { router } = await import('expo-router');
    return router.push(`/reader?id=${encodeURIComponent(b.id)}` as never);
  }
  const WebBrowser = await import('expo-web-browser');
  await WebBrowser.openBrowserAsync(api.readerUrl(b.id), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN, controlsColor: '#D9A441', toolbarColor: '#0E0B14' });
}

export type BookSort = 'nylig' | 'forfatter' | 'serie' | 'tittel';
export const SORTS: { id: BookSort; label: string }[] = [
  { id: 'nylig', label: 'Nylig' },
  { id: 'forfatter', label: 'Forfatter' },
  { id: 'serie', label: 'Serie' },
  { id: 'tittel', label: 'Tittel' },
];

const cmp = (a?: string, b?: string) => (a ?? '￿').localeCompare(b ?? '￿', 'nb', { numeric: true, sensitivity: 'base' });

/** Sorter bøker. «Nylig» = sist lyttet/lest først, så nylig lagt til. */
export function sortBooks<B extends { id: string; title: string; author?: string; series?: string; seriesIndex?: number; addedAt: string }>(list: B[], sort: BookSort, progress: Record<string, BookProgress>): B[] {
  const a = [...list];
  if (sort === 'forfatter') return a.sort((x, y) => cmp(x.author, y.author) || cmp(x.series, y.series) || (x.seriesIndex ?? 0) - (y.seriesIndex ?? 0) || cmp(x.title, y.title));
  if (sort === 'serie') return a.sort((x, y) => cmp(x.series, y.series) || (x.seriesIndex ?? 0) - (y.seriesIndex ?? 0) || cmp(x.title, y.title));
  if (sort === 'tittel') return a.sort((x, y) => cmp(x.title, y.title));
  return a.sort((x, y) => (progress[y.id]?.updatedAt ?? '').localeCompare(progress[x.id]?.updatedAt ?? '') || y.addedAt.localeCompare(x.addedAt));
}

/** Overskrift per gruppe når lista er sortert på forfatter eller serie. */
export function groupKey(b: { author?: string; series?: string }, sort: BookSort): string | null {
  if (sort === 'forfatter') return b.author ?? 'Ukjent forfatter';
  if (sort === 'serie') return b.series ?? 'Uten serie';
  return null;
}
