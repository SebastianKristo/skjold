import { extension } from './paths';
import type { Entry } from './types';

// Hva slags fil det er, ut fra MIME-typen og endelsen. Bestemmer ikon, farge og forhåndsvisning.

export type Kind = 'folder' | 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'doc' | 'sheet' | 'slides' | 'archive' | 'code' | 'other';

const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'log', 'ini', 'conf', 'cfg', 'yaml', 'yml', 'toml', 'tex', 'srt', 'vtt']);
const CODE_EXT = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'py', 'rb', 'go', 'rs', 'swift', 'kt', 'java', 'c', 'h', 'cpp', 'cs', 'sh', 'bash', 'zsh', 'html', 'css', 'scss', 'xml', 'sql', 'php', 'lua', 'dart']);
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'svg', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp']);
const AUDIO_EXT = new Set(['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'opus', 'aiff', 'alac']);
const ARCHIVE_EXT = new Set(['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz']);
const DOC_EXT = new Set(['doc', 'docx', 'odt', 'rtf', 'pages']);
const SHEET_EXT = new Set(['xls', 'xlsx', 'ods', 'numbers']);
const SLIDES_EXT = new Set(['ppt', 'pptx', 'odp', 'key']);

export function kindOf(e: Pick<Entry, 'type' | 'name' | 'mime'>): Kind {
  if (e.type === 'folder') return 'folder';
  const m = (e.mime || '').toLowerCase();
  const x = extension(e.name);
  if (m === 'application/pdf' || x === 'pdf') return 'pdf';
  if (m.startsWith('image/') || IMAGE_EXT.has(x)) return 'image';
  if (m.startsWith('video/') || VIDEO_EXT.has(x)) return 'video';
  if (m.startsWith('audio/') || AUDIO_EXT.has(x)) return 'audio';
  if (CODE_EXT.has(x)) return 'code';
  if (m.startsWith('text/') || TEXT_EXT.has(x)) return 'text';
  if (ARCHIVE_EXT.has(x) || /zip|x-tar|compressed/.test(m)) return 'archive';
  if (SHEET_EXT.has(x) || /spreadsheet|excel/.test(m)) return 'sheet';
  if (SLIDES_EXT.has(x) || /presentation|powerpoint/.test(m)) return 'slides';
  if (DOC_EXT.has(x) || /word|opendocument\.text|rtf/.test(m)) return 'doc';
  return 'other';
}

/** Kan appen vise filen selv? */
export function canPreview(kind: Kind): boolean {
  return ['image', 'video', 'audio', 'pdf', 'text', 'code'].includes(kind);
}

/** Farge per type (fra Skjold-paletten), brukt på ikonet. */
export const KIND_COLOR: Record<Kind, string> = {
  folder: '#f0c46a',
  image: '#e0705a',
  video: '#b04a9a',
  audio: '#7a8cff',
  pdf: '#e7735f',
  text: '#c9c9c3',
  code: '#5fb3a1',
  doc: '#7a8cff',
  sheet: '#5fb3a1',
  slides: '#d9a441',
  archive: '#8b8b86',
  other: '#8b8b86',
};

export const KIND_LABEL: Record<Kind, string> = {
  folder: 'Mappe',
  image: 'Bilde',
  video: 'Video',
  audio: 'Lyd',
  pdf: 'PDF',
  text: 'Tekst',
  code: 'Kode',
  doc: 'Dokument',
  sheet: 'Regneark',
  slides: 'Presentasjon',
  archive: 'Arkiv',
  other: 'Fil',
};

/** Gjett MIME-type ut fra filnavnet (når bildevelgeren ikke sier det). */
export function guessMime(name: string): string {
  const x = extension(name);
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
    mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg',
    pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', zip: 'application/zip',
  };
  return map[x] ?? 'application/octet-stream';
}
