// Farger til mappetegningene, etikettene og kategoriene. Samme verdier som web-appen (drive/web/src/format.ts).

import type { LabelKey } from './types';

/** Lysere (amt > 0) eller mørkere (amt < 0) utgave av en #rrggbb-farge. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Mapper uten egen farge. */
export const DEFAULT_FOLDER = '#8b8b86';
export const folderColor = (e: { color?: string | null }) => e.color || DEFAULT_FOLDER;

/** Fargene man kan gi mapper. null = standard. */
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

export const LABELS: { key: LabelKey; name: string; color: string }[] = [
  { key: 'rod', name: 'Rød', color: '#e0705a' },
  { key: 'gronn', name: 'Grønn', color: '#5fb3a1' },
  { key: 'bla', name: 'Blå', color: '#7a8cff' },
  { key: 'gra', name: 'Grå', color: '#8b8b86' },
  { key: 'gul', name: 'Gul', color: '#f0c46a' },
];
export const labelColor = (k: LabelKey) => LABELS.find((l) => l.key === k)?.color ?? DEFAULT_FOLDER;

/** Kategoriene på Hjem (serverens typer i `by_type`), med fargene fra web-appen. */
export const CATEGORIES: { key: string; types: string[]; name: string; color: string; search: string }[] = [
  { key: 'document', types: ['document', 'pdf'], name: 'Dokumenter', color: '#7a8cff', search: 'document' },
  { key: 'image', types: ['image'], name: 'Bilder', color: '#e0705a', search: 'image' },
  { key: 'video', types: ['video'], name: 'Video', color: '#b04a9a', search: 'video' },
  { key: 'audio', types: ['audio'], name: 'Lyd', color: '#5fb3a1', search: 'audio' },
];

/** Delene i den stablede lagringsstolpen. */
export const STORAGE_PARTS: { key: string; types: string[]; name: string; color: string }[] = [
  { key: 'video', types: ['video'], name: 'Video', color: '#b04a9a' },
  { key: 'doc', types: ['document', 'pdf'], name: 'Dokumenter', color: '#7a8cff' },
  { key: 'image', types: ['image'], name: 'Bilder', color: '#e0705a' },
  { key: 'audio', types: ['audio'], name: 'Lyd', color: '#5fb3a1' },
  { key: 'other', types: ['other', 'archive', 'file', 'text', 'folder'], name: 'Annet', color: '#d9a441' },
];

/** Summer antall og byte for en gruppe typer. Tåler både `{count, bytes}` og bare byte. */
export function sumTypes(by: Record<string, { count: number; bytes: number } | number>, types: string[]): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const t of types) {
    const v = by[t];
    if (typeof v === 'number') bytes += v;
    else if (v) { count += v.count; bytes += v.bytes; }
  }
  return { count, bytes };
}
