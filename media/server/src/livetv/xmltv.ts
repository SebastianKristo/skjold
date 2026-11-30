/**
 * XMLTV (programoversikt) for Direkte-TV: Skjold lager sin egen XMLTV fra kringkasternes offisielle tablå-API-er
 * (epg.ts) som Jellyfin leser som «listings provider». Leseren her er enkel og brukes til å sjekke egne XMLTV-kilder.
 */

export interface Programme {
  channel: string;
  /** ms siden epoch */
  start: number;
  stop: number;
  title: string;
  subTitle?: string | null;
  desc?: string | null;
  /** Kategorier som de står hos kilden (norsk/svensk osv.) */
  categories?: string[];
  /** Jellyfin-kategorier (en): news, kids, sports, movie, series */
  kinds?: string[];
  season?: number | null;
  episode?: number | null;
  live?: boolean;
  rerun?: boolean;
  icon?: string | null;
}

export interface XmltvChannel {
  id: string;
  names: string[];
  icon?: string | null;
}

const XML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
// Tegn som ikke er lov i XML 1.0 fjernes (kontrolltegn i beskrivelser fra API-ene)
// eslint-disable-next-line no-control-regex
const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
export const xmlEscape = (s: string) => s.replace(BAD_XML, '').replace(/[&<>"']/g, (c) => XML_ESC[c]!);

/** 20261130183000 +0000 */
export function xmltvTime(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())} +0000`;
}

/** «20261130183000 +0100» / «20261130183000» (UTC) → ms */
export function parseXmltvTime(s: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{2})?:?(\d{2})?/.exec(s.trim());
  if (!m) return null;
  const utc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  if (!m[7]) return utc;
  const sign = m[7].startsWith('-') ? -1 : 1;
  const off = sign * (Math.abs(+m[7]) * 60 + +(m[8] ?? 0));
  return utc - off * 60_000;
}

export function buildXmltv(channels: XmltvChannel[], programmes: Programme[], lang = 'nb'): string {
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE tv SYSTEM "xmltv.dtd">', '<tv generator-info-name="Skjold Media">'];
  for (const c of channels) {
    out.push(`  <channel id="${xmlEscape(c.id)}">`);
    for (const n of c.names) out.push(`    <display-name>${xmlEscape(n)}</display-name>`);
    if (c.icon) out.push(`    <icon src="${xmlEscape(c.icon)}"/>`);
    out.push('  </channel>');
  }
  const sorted = [...programmes].sort((a, b) => (a.channel === b.channel ? a.start - b.start : a.channel < b.channel ? -1 : 1));
  for (const p of sorted) {
    if (!(p.stop > p.start)) continue;
    out.push(`  <programme start="${xmltvTime(p.start)}" stop="${xmltvTime(p.stop)}" channel="${xmlEscape(p.channel)}">`);
    out.push(`    <title lang="${lang}">${xmlEscape(p.title)}</title>`);
    if (p.subTitle) out.push(`    <sub-title lang="${lang}">${xmlEscape(p.subTitle)}</sub-title>`);
    if (p.desc) out.push(`    <desc lang="${lang}">${xmlEscape(p.desc)}</desc>`);
    for (const c of p.categories ?? []) out.push(`    <category lang="${lang}">${xmlEscape(c)}</category>`);
    for (const k of p.kinds ?? []) out.push(`    <category lang="en">${xmlEscape(k)}</category>`);
    if (p.icon) out.push(`    <icon src="${xmlEscape(p.icon)}"/>`);
    if (p.season != null || p.episode != null) {
      // xmltv_ns er 0-basert: «sesong-1 . episode-1 .»
      const s = p.season != null ? String(p.season - 1) : '';
      const e = p.episode != null ? String(p.episode - 1) : '';
      out.push(`    <episode-num system="xmltv_ns">${s}.${e}.</episode-num>`);
    }
    if (p.live) out.push('    <live/>');
    if (p.rerun) out.push('    <previously-shown/>');
    out.push('  </programme>');
  }
  out.push('</tv>');
  return `${out.join('\n')}\n`;
}

const unescape = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

const attrOf = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? unescape(m[2] ?? m[3] ?? '') : null;
};
const textOf = (body: string, el: string) => {
  const m = new RegExp(`<${el}\\b[^>]*>([\\s\\S]*?)</${el}>`).exec(body);
  return m ? unescape(m[1]!.trim()) : null;
};

/** Enkel XMLTV-leser (kanaler og programmer). Kaster når teksten ikke er XMLTV. */
export function parseXmltv(text: string): { channels: XmltvChannel[]; programmes: Programme[] } {
  if (!/<tv[\s>]/.test(text)) throw new Error('Ikke en XMLTV-fil (mangler <tv>)');
  const channels: XmltvChannel[] = [];
  for (const m of text.matchAll(/<channel\b([^>]*)>([\s\S]*?)<\/channel>/g)) {
    const id = attrOf(m[1]!, 'id');
    if (!id) continue;
    const names = [...m[2]!.matchAll(/<display-name\b[^>]*>([\s\S]*?)<\/display-name>/g)].map((x) => unescape(x[1]!.trim())).filter(Boolean);
    const icon = /<icon\b([^>]*)\/?>/.exec(m[2]!);
    channels.push({ id, names, icon: icon ? attrOf(icon[1]!, 'src') : null });
  }
  const programmes: Programme[] = [];
  for (const m of text.matchAll(/<programme\b([^>]*)>([\s\S]*?)<\/programme>/g)) {
    const channel = attrOf(m[1]!, 'channel');
    const start = parseXmltvTime(attrOf(m[1]!, 'start') ?? '');
    const stop = parseXmltvTime(attrOf(m[1]!, 'stop') ?? '');
    if (!channel || start == null) continue;
    const body = m[2]!;
    programmes.push({
      channel,
      start,
      stop: stop ?? start,
      title: textOf(body, 'title') ?? '',
      subTitle: textOf(body, 'sub-title'),
      desc: textOf(body, 'desc'),
      categories: [...body.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/g)].map((x) => unescape(x[1]!.trim())),
      live: /<live\s*\/>/.test(body),
      rerun: /<previously-shown\b/.test(body),
    });
  }
  return { channels, programmes };
}
