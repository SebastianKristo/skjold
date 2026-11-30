/**
 * Navn på utgaver (versjoner) av en film: «Director's Cut», «Extended», «4K HDR» … ut fra filnavnet.
 *
 * Følger navnereglene folk bruker for Jellyfin og Plex:
 *  - `Film (2010) {edition-Director's Cut}.mkv`         → «Director's Cut»
 *  - `Film (2010) - Director's Cut.mkv`                 → «Director's Cut» (alt etter « - » som ikke bare er kvalitet)
 *  - `Film.2010.Extended.Cut.1080p.BluRay.mkv`          → «Extended» (kjente ord hvor som helst i navnet)
 *  - `Film (2010) - 1080p.mkv`                          → ingen utgave (bare kvalitet) – navnet blir oppløsningen
 * Rene funksjoner uten I/O – testet i test/editions.test.ts.
 */
import path from 'node:path';

/** Kjente utgaver: mønster → navnet vi viser. Rekkefølgen teller (lengste/mest presise først). */
const KNOWN: [RegExp, string][] = [
  [/\bdirector'?s?[\s._-]*cut\b/i, "Director's Cut"],
  [/\bfinal[\s._-]*cut\b/i, 'Final Cut'],
  [/\bextended(?:[\s._-]*(?:cut|edition|version))?\b/i, 'Extended'],
  [/\btheatrical(?:[\s._-]*(?:cut|edition|version))?\b/i, 'Theatrical'],
  [/\bunrated\b/i, 'Unrated'],
  [/\buncut\b/i, 'Uncut'],
  [/\b(?:4k[\s._-]*)?remaster(?:ed)?\b/i, 'Remastered'],
  [/\bimax\b/i, 'IMAX'],
  [/\bspecial[\s._-]*edition\b/i, 'Special Edition'],
  [/\bcollector'?s?[\s._-]*edition\b/i, "Collector's Edition"],
  [/\bultimate(?:[\s._-]*(?:cut|edition))?\b/i, 'Ultimate'],
  [/\banniversary(?:[\s._-]*edition)?\b/i, 'Anniversary'],
  [/\bcriterion\b/i, 'Criterion'],
  [/\bopen[\s._-]*matte\b/i, 'Open Matte'],
  [/\bblack[\s._-]*(?:and|&)[\s._-]*(?:chrome|white)\b/i, 'Black and White'],
];

/** Ord som bare sier noe om kvalitet/kilde – et suffiks av bare slike er ikke en utgave. */
const QUALITY_WORDS =
  /^(?:\d{3,4}[pi]|[48]k|uhd|fhd|hd|sd|hdr10\+?|hdr|dv|dovi|dolby|vision|sdr|hlg|x26[45]|h\.?26[45]|hevc|avc|av1|vp9|10bit|8bit|bluray|blu|ray|bdrip|brrip|bdremux|remux|web|webdl|webrip|dl|hdtv|dvdrip|dvd|atmos|truehd|dts|hd|ma|x|ddp?|eac3|ac3|aac|flac|5\.1|7\.1|2\.0|proper|repack|multi|nordic|norsk|nor|eng)$/i;

const titleCase = (s: string) => s.replace(/\b([a-zæøå])([a-zæøå']*)/gi, (_m, a: string, b: string) => a.toUpperCase() + b.toLowerCase());

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Filnavnet uten tittelen foran («Extended Family (2010) - Unrated» → «(2010) - Unrated»), så ord i tittelen ikke tolkes som utgave. */
function withoutTitle(base: string, title?: string | null): string {
  const words = (title ?? '').split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (!words.length) return base;
  const re = new RegExp(`^\\W*${words.map(escape).join("[^\\p{L}\\p{N}']+")}`, 'iu');
  return base.replace(re, '');
}

/** Utgaven i et filnavn (med eller uten mappe), eller null. `title` (filmens tittel) tas bort foran før tolkingen. */
export function parseEdition(file: string, title?: string | null): string | null {
  const base = path.basename(file, path.extname(file));
  // 1) Plex-stil {edition-…}
  const tag = /\{edition-([^}]+)\}/i.exec(base);
  if (tag) return cleanEdition(tag[1]!);
  // 2) Kjente ord hvor som helst (etter tittelen)
  const rest0 = withoutTitle(base, title);
  for (const [re, name] of KNOWN) if (re.test(rest0)) return name;
  // 3) Jellyfin-stil: «Film (2010) - Noe» – det etter siste « - », når det ikke bare er kvalitet eller et årstall
  const dash = rest0.lastIndexOf(' - ');
  if (dash >= 0) {
    const suffix = rest0.slice(dash + 3).replace(/[[\]()]/g, ' ').trim();
    if (suffix && !/^(?:19|20)\d\d$/.test(suffix)) {
      const words = suffix.split(/[\s._-]+/).filter(Boolean);
      const rest = words.filter((w) => !QUALITY_WORDS.test(w));
      if (rest.length) return cleanEdition(rest.join(' '));
    }
  }
  return null;
}

function cleanEdition(s: string): string | null {
  const t = s.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  for (const [re, name] of KNOWN) if (re.test(t) && t.replace(re, '').trim().length === 0) return name;
  // Behold store bokstaver brukeren skrev (IMAX, 3D), ellers stor forbokstav
  return /[A-ZÆØÅ]/.test(t) ? t : titleCase(t);
}

export interface SourceLike {
  path: string;
  size?: number;
  video?: { width: number; height: number; hdr?: string | null } | null;
}

/** «4K», «1080p» … ut fra bildet (samme trinn som kvalitetsmerkene). */
export function resolutionLabel(v: SourceLike['video']): string | null {
  if (!v || (!v.width && !v.height)) return null;
  const h = Math.max(v.height, Math.round((v.width * 9) / 16));
  return v.width >= 3200 || h >= 2000 ? '4K' : h >= 1400 ? '1440p' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h >= 560 ? '576p' : `${v.height}p`;
}

const HDR_LABEL: Record<string, string> = { HDR10: 'HDR', HLG: 'HLG', DV: 'Dolby Vision' };

/**
 * Navn og utgave for hver kilde: `edition` fra filnavnet (eller null), `name` = utgaven, ellers oppløsning (+ HDR),
 * ellers `fallback` (Jellyfins eget navn) eller filnavnet. Like navn får oppløsningen og så et nummer bak seg.
 */
export function labelSources<T extends SourceLike>(
  sources: T[],
  opts: { title?: string | null; fallback?: (s: T) => string | null | undefined } = {},
): (T & { name: string; edition: string | null })[] {
  const { title, fallback } = opts;
  const out = sources.map((s) => {
    const edition = parseEdition(s.path, title);
    const res = resolutionLabel(s.video);
    const hdr = s.video?.hdr ? HDR_LABEL[s.video.hdr] : undefined;
    const quality = res ? [res, hdr].filter(Boolean).join(' ') : null;
    const name = edition ?? quality ?? (fallback?.(s) || null) ?? (path.basename(s.path, path.extname(s.path)) || 'Versjon');
    return { ...s, name, edition, quality };
  });
  if (out.length > 1) {
    const dupes = (): Set<string> => {
      const c = new Map<string, number>();
      for (const o of out) c.set(o.name, (c.get(o.name) ?? 0) + 1);
      return new Set([...c].filter(([, n]) => n > 1).map(([k]) => k));
    };
    const d1 = dupes();
    for (const o of out) if (d1.has(o.name) && o.edition && o.quality) o.name = `${o.edition} · ${o.quality}`;
    const d2 = dupes();
    const seen = new Map<string, number>();
    for (const o of out) {
      if (!d2.has(o.name)) continue;
      const n = (seen.get(o.name) ?? 0) + 1;
      seen.set(o.name, n);
      if (n > 1) o.name = `${o.name} (${n})`;
    }
  }
  return out.map(({ quality: _q, ...rest }) => rest as T & { name: string; edition: string | null });
}
