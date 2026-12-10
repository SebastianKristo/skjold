/** Filtype ut fra filendelsen. Holder for det Drive trenger (forhåndsvisning, søk etter type, miniatyrer). */
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/opus',
  pdf: 'application/pdf',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', log: 'text/plain', json: 'application/json', xml: 'application/xml',
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', ts: 'text/plain', tex: 'text/x-tex', yml: 'text/yaml', yaml: 'text/yaml',
  py: 'text/x-python', sh: 'text/x-shellscript', ini: 'text/plain', conf: 'text/plain', rtf: 'application/rtf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  pages: 'application/x-iwork-pages-sffpages', numbers: 'application/x-iwork-numbers-sffnumbers', key: 'application/x-iwork-keynote-sffkey',
  zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar',
  'skjold-skriv': 'application/vnd.skjold.skriv+json', 'skjold-notat': 'application/vnd.skjold.notat+json',
  epub: 'application/epub+zip', dmg: 'application/x-apple-diskimage', iso: 'application/x-iso9660-image',
};

export function mimeFor(name: string): string {
  const i = name.lastIndexOf('.');
  const ext = i > 0 ? name.slice(i + 1).toLowerCase() : '';
  return TYPES[ext] ?? 'application/octet-stream';
}

/** Grov kategori, brukt av søk (`type=`) og bruksoversikten. */
export function kindOf(mime: string | null, type: string): string {
  if (type === 'folder') return 'folder';
  const m = mime ?? '';
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf') return 'pdf';
  // Snarveier til Skjold Skriv og Skjold Notat er dokumenter (søk etter type og bruksoversikten).
  if (m.startsWith('application/vnd.skjold.')) return 'document';
  if (m.startsWith('text/') || /word|excel|sheet|presentation|powerpoint|opendocument|rtf|iwork|json|xml/.test(m)) return 'document';
  if (/zip|gzip|tar|7z|rar|diskimage|iso/.test(m)) return 'archive';
  return 'other';
}

const THUMB_IMAGE = /^image\/(jpeg|png|gif|webp|avif|tiff|bmp|svg\+xml)$/;

/**
 * Dokumenter som får miniatyr (første side): Kontor- og Office-filer og ren tekst. Lages av Skjold Kontor (motoren)
 * når den svarer, ellers av reserven i tekstside.ts. Se thumbs.ts.
 */
const THUMB_DOKUMENT = new Set([
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint', 'application/rtf',
  'text/plain', 'text/markdown', 'text/csv',
]);

/** Er dette et dokument som får miniatyr av første side? */
export function erDokumentMiniatyr(mime: string | null): boolean {
  return Boolean(mime && THUMB_DOKUMENT.has(mime));
}

/** Kan vi lage miniatyr av denne typen? (Bilder med sharp, video med ffmpeg, PDF med pdftoppm, dokumenter med Kontor.) */
export function canThumb(mime: string | null): boolean {
  if (!mime) return false;
  return THUMB_IMAGE.test(mime) || mime.startsWith('video/') || mime === 'application/pdf' || THUMB_DOKUMENT.has(mime);
}
