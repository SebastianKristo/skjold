import type { Entry } from './api';

const nf = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 1 });

export function bytes(n: number | null | undefined): string {
  if (n == null) return '–';
  if (n < 1024) return `${n} B`;
  const u = ['kB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${nf.format(v)} ${u[i]}`;
}

const dato = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
const tid = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit' });

export function when(ms: number | null | undefined): string {
  if (!ms) return '–';
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `i dag ${tid.format(d)}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `i går ${tid.format(d)}`;
  return dato.format(d);
}

export const full = (ms: number) => `${dato.format(new Date(ms))} ${tid.format(new Date(ms))}`;

export type Kind = 'folder' | 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'document' | 'sheet' | 'slides' | 'archive' | 'other';

export function kind(e: Pick<Entry, 'type' | 'mime' | 'name'>): Kind {
  if (e.type === 'folder') return 'folder';
  const m = e.mime ?? '';
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf') return 'pdf';
  if (/sheet|excel|csv|numbers/.test(m)) return 'sheet';
  if (/presentation|powerpoint|keynote/.test(m)) return 'slides';
  if (m.startsWith('text/') || m === 'application/json' || m === 'application/xml') return 'text';
  if (/word|opendocument|rtf|pages/.test(m)) return 'document';
  if (/zip|gzip|tar|7z|rar|diskimage|iso/.test(m)) return 'archive';
  return 'other';
}

/** Fargen til hver filtype (fra Skjold-paletten). */
export const KIND_COLOR: Record<Kind, string> = {
  folder: '#f0c46a', image: '#e0705a', video: '#b04a9a', audio: '#5fb3a1', pdf: '#e0705a', text: '#8b8b86',
  document: '#7a8cff', sheet: '#5fb3a1', slides: '#d9a441', archive: '#8b8b86', other: '#8b8b86',
};

export const KIND_NAME: Record<Kind, string> = {
  folder: 'Mappe', image: 'Bilde', video: 'Video', audio: 'Lyd', pdf: 'PDF', text: 'Tekst', document: 'Dokument',
  sheet: 'Regneark', slides: 'Presentasjon', archive: 'Arkiv', other: 'Fil',
};

export const canPreview = (e: Entry) => ['image', 'video', 'audio', 'pdf', 'text'].includes(kind(e));
