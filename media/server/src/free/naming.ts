/**
 * Filnavn og metadata for nedlastinger til biblioteket (docs/GRATIS-FILMER.md «Last ned til biblioteket»).
 * Jellyfin-navn: filmer «Tittel (År)/Tittel (År).ext», serier «Serie/Season 01/Serie - S01E01 - Episodenavn.ext».
 * Ved siden av filen skrives en .nfo med lisensen og kilden i <plot>, og en kilde.txt i film- eller seriemappen,
 * så krediteringen følger filen. Rene funksjoner (testes i test/free-download.test.ts).
 */
import type { Licence } from './types.js';

/** Filtyper vi lagrer. Andre endelser blir .mp4 (Archive sine avledede filer er nesten alltid MP4). */
const VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mkv', 'mov', 'avi', 'mpg', 'mpeg']);
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * Et trygt fil- eller mappenavn: ingen skråstreker, ingen tegn Windows/SMB ikke tåler (<>:"/\|?*), ingen
 * kontrolltegn, ikke «.» eller «..», ingen punktum eller mellomrom til slutt, høyst 120 tegn.
 */
export function sanitizeName(raw: unknown, fallback = 'Uten tittel'): string {
  let s = String(raw ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/:/g, ' -')
    .replace(/[<>"/\\|?*]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  if (s.length > 120) s = s.slice(0, 120).replace(/[.\s-]+$/, '').trim();
  if (!s || s === '.' || s === '..') return fallback;
  if (RESERVED.test(s)) s = `${s}_`;
  return s;
}

/** Filendelsen til en fil hos kilden (fra navnet eller adressen), alltid en vi kjenner. */
export function videoExt(nameOrUrl: string, mime?: string | null): string {
  const clean = String(nameOrUrl ?? '').split(/[?#]/)[0]!;
  const m = /\.([a-z0-9]{2,4})$/i.exec(clean);
  const ext = m?.[1]?.toLowerCase();
  if (ext && VIDEO_EXT.has(ext)) return ext;
  if (mime === 'video/webm') return 'webm';
  if (mime === 'video/ogg') return 'ogv';
  if (mime === 'video/x-matroska') return 'mkv';
  if (mime === 'video/quicktime') return 'mov';
  return 'mp4';
}

const pad = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

/** «Tittel (År)» – eller bare «Tittel» uten kjent år. */
export function filmName(title: string, year: number | null): string {
  // Archive-titler har ofte året i parentes allerede («Nosferatu (1922)»)
  const t = sanitizeName(year ? String(title ?? '').replace(new RegExp(`\\s*[(\\[]${year}[)\\]]`, 'g'), ' ') : title);
  return year ? `${t} (${year})` : t;
}

/** Stien til en film, relativt til bibliotekmappen: «Tittel (År)/Tittel (År).mp4». */
export function filmPath(title: string, year: number | null, ext: string): string {
  const name = filmName(title, year);
  return `${name}/${name}.${ext}`;
}

/** Stien til en episode: «Serie/Season 01/Serie - S01E01 - Episodenavn.mp4». */
export function episodePath(series: string, season: number, episode: number, episodeTitle: string | null, ext: string): string {
  const s = sanitizeName(series);
  const code = `S${pad(season)}E${pad(episode)}`;
  const t = episodeTitle ? sanitizeName(episodeTitle, '') : '';
  const file = t && t.toLowerCase() !== s.toLowerCase() ? `${s} - ${code} - ${t}` : `${s} - ${code}`;
  // Lange episodenavn: kort ned så hele filnavnet holder seg under 200 tegn
  const short = file.length > 200 ? file.slice(0, 200).replace(/[.\s-]+$/, '') : file;
  return `${s}/Season ${pad(season)}/${short}.${ext}`;
}

/** Er stien trygg (relativ, ingen «..», ingen tomme deler)? Sjekkes før noe skrives. */
export function isSafeRelPath(rel: string): boolean {
  if (typeof rel !== 'string' || !rel || rel.startsWith('/') || rel.includes('\\') || rel.includes('\0')) return false;
  return rel.split('/').every((p) => p && p !== '.' && p !== '..');
}

export interface Credit {
  title: string;
  year: number | null;
  overview: string | null;
  licence: Licence;
  attribution: string | null;
  sourceLabel: string;
  sourceUrl: string;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** «Lisens: Offentlig eiendom · Kilde: Internet Archive (https://…)» – og opphavet når det finnes. */
export function creditLine(c: Pick<Credit, 'licence' | 'attribution' | 'sourceLabel' | 'sourceUrl'>): string {
  const lic = c.licence.url ? `${c.licence.label} (${c.licence.url})` : c.licence.label;
  return [`Lisens: ${lic}`, c.attribution ? `Opphav: ${c.attribution}` : null, `Kilde: ${c.sourceLabel} (${c.sourceUrl})`].filter(Boolean).join(' · ');
}

const plot = (c: Credit) => [c.overview?.trim(), creditLine(c)].filter(Boolean).join('\n\n');

/** .nfo for en film (Jellyfin leser <filnavn>.nfo ved siden av filen). */
export function movieNfo(c: Credit): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<movie>',
    `  <title>${xml(c.title)}</title>`,
    c.year ? `  <year>${c.year}</year>` : null,
    `  <plot>${xml(plot(c))}</plot>`,
    c.attribution ? `  <credits>${xml(c.attribution)}</credits>` : null,
    `  <tag>${xml(c.licence.label)}</tag>`,
    '  <tag>Gratis filmer</tag>',
    '</movie>',
    '',
  ]
    .filter((l) => l != null)
    .join('\n');
}

/** .nfo for en episode. */
export function episodeNfo(c: Credit & { series: string; season: number; episode: number }): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<episodedetails>',
    `  <title>${xml(c.title)}</title>`,
    `  <showtitle>${xml(c.series)}</showtitle>`,
    `  <season>${c.season}</season>`,
    `  <episode>${c.episode}</episode>`,
    c.year ? `  <year>${c.year}</year>` : null,
    `  <plot>${xml(plot(c))}</plot>`,
    '</episodedetails>',
    '',
  ]
    .filter((l) => l != null)
    .join('\n');
}

/** tvshow.nfo i seriemappen. */
export function showNfo(c: Credit): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<tvshow>',
    `  <title>${xml(c.title)}</title>`,
    c.year ? `  <year>${c.year}</year>` : null,
    `  <plot>${xml(plot(c))}</plot>`,
    `  <tag>${xml(c.licence.label)}</tag>`,
    '  <tag>Gratis filmer</tag>',
    '</tvshow>',
    '',
  ]
    .filter((l) => l != null)
    .join('\n');
}

/** kilde.txt: lisensen og kilden i klartekst, så krediteringen ikke går tapt. */
export function sourceText(c: Credit, extra: string[] = []): string {
  return [
    `${c.title}${c.year ? ` (${c.year})` : ''}`,
    '',
    `Lisens: ${c.licence.label}${c.licence.url ? ` – ${c.licence.url}` : ''}`,
    c.attribution ? `Opphav: ${c.attribution}` : null,
    `Kilde: ${c.sourceLabel} – ${c.sourceUrl}`,
    ...extra,
    '',
    'Lastet ned med Gratis filmer i Skjold Media. Behold denne filen sammen med filmen.',
    '',
  ]
    .filter((l) => l != null)
    .join('\n');
}
