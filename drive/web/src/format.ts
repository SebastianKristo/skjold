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
  if (snarveiApp(e)) return 'document';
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

/** Snarveiene til Skjold Skriv og Skjold Notat (små JSON-filer som åpner dokumentet i appen). */
export const SNARVEI = {
  skriv: { ext: '.skjold-skriv', mime: 'application/vnd.skjold.skriv+json', navn: 'Skriv', produkt: 'Skjold Skriv', farge: '#7a8cff' },
  notat: { ext: '.skjold-notat', mime: 'application/vnd.skjold.notat+json', navn: 'Notat', produkt: 'Skjold Notat', farge: '#5fb3a1' },
} as const;
export type SnarveiApp = keyof typeof SNARVEI;

export function snarveiApp(e: Pick<Entry, 'type' | 'mime' | 'name'>): SnarveiApp | null {
  if (e.type !== 'file') return null;
  const n = e.name.toLowerCase();
  for (const k of ['skriv', 'notat'] as const) if (n.endsWith(SNARVEI[k].ext) || e.mime === SNARVEI[k].mime) return k;
  return null;
}

/** Navnet som vises: snarveier uten endelsen («Rapport», ikke «Rapport.skjold-skriv»). */
export function visNavn(e: Pick<Entry, 'type' | 'mime' | 'name'>): string {
  const a = snarveiApp(e);
  return a && e.name.toLowerCase().endsWith(SNARVEI[a].ext) ? e.name.slice(0, -SNARVEI[a].ext.length) : e.name;
}

/** Bare http(s)-adresser åpnes fra en snarvei. */
export function trygUrl(v: string): string | null {
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

export const canPreview = (e: Entry) => ['image', 'video', 'audio', 'pdf', 'text'].includes(kind(e));

/** Naturlig sortering: «[2] B» før «[10] A», store og små bokstaver likt. */
export const collator = new Intl.Collator('nb', { numeric: true, sensitivity: 'base' });

export type SortBy = 'name' | 'mtime' | 'size' | 'created';
export function sortEntries<T extends Entry>(list: T[], by: SortBy, order: 'asc' | 'desc', foldersFirst = true): T[] {
  const dir = order === 'desc' ? -1 : 1;
  return [...list].sort((a, b) => {
    if (foldersFirst && a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    let c = 0;
    if (by === 'mtime') c = a.mtime - b.mtime;
    else if (by === 'size') c = a.size - b.size;
    else if (by === 'created') c = (a.created_at ?? 0) - (b.created_at ?? 0);
    if (c === 0) c = collator.compare(a.name, b.name);
    return c * dir;
  });
}

const rel = new Intl.RelativeTimeFormat('nb', { numeric: 'auto' });
/** «for 2 dager siden», «i går», «for 5 minutter siden». */
export function ago(ms: number): string {
  const s = (ms - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 60) return 'akkurat nå';
  if (a < 3600) return rel.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rel.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return rel.format(Math.round(s / 86400), 'day');
  if (a < 86400 * 365) return rel.format(Math.round(s / (86400 * 30)), 'month');
  return rel.format(Math.round(s / (86400 * 365)), 'year');
}

const kort = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short' });
/** «14. nov.» i år, ellers med år. */
export function shortDate(ms: number): string {
  const d = new Date(ms);
  return d.getFullYear() === new Date().getFullYear() ? kort.format(d) : dato.format(d);
}

/** Grupper etter tid, slik Delt med meg og Aktivitet viser dem. */
export function timeGroup(ms: number): string {
  const now = new Date();
  const d = new Date(ms);
  const day = 86400_000;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ms >= start) return 'I dag';
  if (ms >= start - day) return 'I går';
  if (ms >= start - 6 * day) return 'Denne uken';
  if (ms >= start - 29 * day) return 'Denne måneden';
  if (d.getFullYear() === now.getFullYear()) return 'Tidligere i år';
  if (d.getFullYear() === now.getFullYear() - 1) return 'I fjor';
  return 'Eldre';
}

export function groupBy<T>(list: T[], key: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const t of list) {
    const k = key(t);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(t);
  }
  return [...m.entries()];
}

/** Fargene man kan gi mapper (Skjold-paletten og noen til). null = standard. */
export const FOLDER_COLORS: { name: string; color: string | null }[] = [
  { name: 'Standard', color: null },
  { name: 'Korall', color: '#e0705a' },
  { name: 'Gull', color: '#f0c46a' },
  { name: 'Grønn', color: '#5fb3a1' },
  { name: 'Blå', color: '#7a8cff' },
  { name: 'Lilla', color: '#b04a9a' },
  { name: 'Rosa', color: '#e88aa8' },
  { name: 'Hav', color: '#5aa9c8' },
  { name: 'Oliven', color: '#a3b86c' },
  { name: 'Leire', color: '#b07a5a' },
  { name: 'Skifer', color: '#6f7a86' },
];
export const DEFAULT_FOLDER = '#8b8b86';
export const folderColor = (e: Pick<Entry, 'color'>) => e.color || DEFAULT_FOLDER;

export const LABEL_COLORS: Record<string, { name: string; color: string }> = {
  rod: { name: 'Rød', color: '#e0705a' },
  gronn: { name: 'Grønn', color: '#5fb3a1' },
  bla: { name: 'Blå', color: '#7a8cff' },
  gra: { name: 'Grå', color: '#8b8b86' },
  gul: { name: 'Gul', color: '#f0c46a' },
};

/** Lysere (amt > 0) eller mørkere (amt < 0) utgave av en #rrggbb-farge. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Kategoriene på Hjem (serverens typer). */
export const CATEGORIES: { key: string; types: string[]; name: string; color: string; icon: string }[] = [
  { key: 'document', types: ['document', 'pdf'], name: 'Dokumenter', color: '#7a8cff', icon: 'text' },
  { key: 'image', types: ['image'], name: 'Bilder', color: '#e0705a', icon: 'image' },
  { key: 'video', types: ['video'], name: 'Video', color: '#b04a9a', icon: 'video' },
  { key: 'audio', types: ['audio'], name: 'Lyd', color: '#5fb3a1', icon: 'audio' },
];
