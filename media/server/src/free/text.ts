/** Små teksthjelpere for Gratis filmer: HTML til ren tekst, XML-tegn og varigheter. Rene funksjoner. */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** HTML (beskrivelser hos Archive og Commons) til ren tekst med avsnitt. */
export function htmlToText(raw: unknown, max = 1500): string | null {
  const s = Array.isArray(raw) ? raw.join('\n') : typeof raw === 'string' ? raw : '';
  if (!s.trim()) return null;
  const text = decodeEntities(
    s
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\s*\/\s*(p|div|li|h\d)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')} …` : text;
}

/**
 * Varighet i sekunder fra det kildene skriver: 5025, «5025.4», «1:23:45», «83:20», «83 min», «1h 23m», «PT1H23M45S».
 */
export function parseDuration(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)) || null;
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(s);
  if (iso && (iso[1] || iso[2] || iso[3])) return Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Math.round(Number(iso[3] ?? 0)) || null;
  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?$/.exec(s);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] != null ? Number(clock[3]) : null];
    return (c != null ? a * 3600 + b * 60 + c : a * 60 + b) || null;
  }
  const h = /(\d+)\s*(h|t|hr|hour|hours|time|timer)\b/i.exec(s);
  const m = /(\d+)\s*(m|min|mins|minute|minutes|minutt|minutter)\b/i.exec(s);
  if (h || m) return (Number(h?.[1] ?? 0) * 3600 + Number(m?.[1] ?? 0) * 60) || null;
  return null;
}

/** Til sammenligning i søk: små bokstaver, uten aksenter og tegn. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9æøå]+/g, ' ')
    .trim();
}

export const first = (v: unknown): string | null => {
  const x = Array.isArray(v) ? v[0] : v;
  return typeof x === 'string' && x.trim() ? x.trim() : typeof x === 'number' ? String(x) : null;
};
