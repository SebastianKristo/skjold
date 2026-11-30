/**
 * Programoversikt fra kringkasternes egne, offentlige tablå-API-er:
 *  - NRK: psapi.nrk.no/epg/<kanal>?date=ÅÅÅÅ-MM-DD (åpent API, dokumentert på psapi.nrk.no/documentation)
 *  - SVT: api.svt.se/tablatjansten (Tablåtjänsten; gratis nøkkel fra SVT, se api.svt.se/tablatjansten/docs)
 * Vi henter ikke fra kommersielle TV-guide-nettsteder. Kanaler uten offentlig tablå får plassholdere («Direkte»)
 * så rutenettet ikke er tomt.
 *
 * Svarformatene er ikke formelt versjonert – leserne under er tolerante (flere feltnavn, /Date(…)/ og ISO-tider,
 * ISO 8601-varighet eller sekunder) og testes med eksempler i test/livetv.test.ts.
 */
import type { Programme } from './xmltv.js';

export const NRK_PSAPI = 'https://psapi.nrk.no';
export const SVT_TABLA = 'https://api.svt.se/tablatjansten';

type J = Record<string, any>;

/** «/Date(1764525600000+0100)/», ISO-streng, sekunder eller ms → ms */
export function parseTime(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
  const s = String(v);
  const d = /\/Date\((-?\d+)([+-]\d{4})?\)\//.exec(s);
  if (d) return Number(d[1]);
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** «PT1H30M», «PT45M10S», «00:30:00», sekunder (tall) → sekunder */
export function parseDuration(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 100_000 ? v / 1000 : v;
  const s = String(v).trim();
  const iso = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(s);
  if (iso && s.length > 1) return (+(iso[1] ?? 0)) * 86400 + (+(iso[2] ?? 0)) * 3600 + (+(iso[3] ?? 0)) * 60 + +(iso[4] ?? 0);
  const hms = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (hms) return +hms[1]! * 3600 + +hms[2]! * 60 + +(hms[3] ?? 0);
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const first = (o: J, keys: string[]) => {
  for (const k of keys) {
    const v = k.includes('.') ? k.split('.').reduce<any>((a, p) => (a == null ? a : a[p]), o) : o[k];
    if (v != null && v !== '') return v;
  }
  return null;
};

const KIND_RULES: [RegExp, string][] = [
  [/nyhet|news|nyheter|dagsrevy|aktuellt|rapport|nyheder|tv-avisen/i, 'news'],
  [/barn|kids|children|super|ramasjang/i, 'kids'],
  [/sport|fotball|fotboll|ski|håndball/i, 'sports'],
  [/film|movie|spelfilm|spillefilm/i, 'movie'],
  [/serie|series|drama/i, 'series'],
];

/** Kildens kategorier → Jellyfins (en) så Jellyfin merker nyheter, barn, sport og film. */
export function kindsFor(categories: string[], channelKids = false): string[] {
  const kinds = new Set<string>();
  for (const c of categories) for (const [re, k] of KIND_RULES) if (re.test(c)) kinds.add(k);
  if (channelKids) kinds.add('kids');
  return [...kinds];
}

/** Én oppføring fra NRK psapi/epg → Programme */
function nrkEntry(channel: string, e: J, kids: boolean): Programme | null {
  const start = parseTime(first(e, ['actualStart', 'plannedStart', 'startTime', 'start']));
  if (start == null) return null;
  const endRaw = parseTime(first(e, ['actualEnd', 'plannedEnd', 'endTime', 'end']));
  const dur = parseDuration(first(e, ['duration', 'plannedDuration', 'durationInSeconds']));
  const stop = endRaw ?? (dur != null ? start + dur * 1000 : null);
  if (stop == null || stop <= start) return null;
  const title = String(first(e, ['title', 'titles.title', 'programTitle', 'name']) ?? '').trim();
  if (!title) return null;
  const cat = first(e, ['category.displayValue', 'category.name', 'category', 'genre']);
  const categories = cat ? [String(typeof cat === 'object' ? cat.displayValue ?? cat.id ?? '' : cat)].filter(Boolean) : [];
  const sub = first(e, ['subtitle', 'titles.subtitle', 'episodeTitle']);
  return {
    channel,
    start,
    stop,
    title,
    subTitle: sub ? String(sub) : null,
    desc: (first(e, ['description', 'shortDescription', 'longDescription', 'titles.subtitle']) as string | null) ?? null,
    categories,
    kinds: kindsFor([...categories, title], kids),
    live: !!first(e, ['isLive', 'live']),
    rerun: !!first(e, ['isRerun', 'rerun']),
  };
}

/**
 * NRK psapi/epg-svar → programmer. Svaret er en liste med `{ channel, entries }` (én per kanal i forespørselen);
 * `channelOf` oversetter NRKs kanal-id til tvg-id.
 */
export function parseNrkEpg(json: unknown, channelOf: (nrkId: string) => string | null, kidsOf: (nrkId: string) => boolean = () => false): Programme[] {
  const blocks: J[] = Array.isArray(json) ? json : json && typeof json === 'object' ? [json as J] : [];
  const out: Programme[] = [];
  for (const b of blocks) {
    const id = String(first(b, ['channel.id', 'channelId', 'id']) ?? '').toLowerCase();
    const ch = channelOf(id);
    if (!ch) continue;
    const entries: J[] = first(b, ['entries', 'programs', 'programmes', 'schedule']) ?? [];
    for (const e of Array.isArray(entries) ? entries : []) {
      const p = nrkEntry(ch, e, kidsOf(id));
      if (p) out.push(p);
    }
  }
  return dedupe(out);
}

/** SVT Tablåtjänsten-svar → programmer (`programLocationTable.schedule` eller en liste med `schedule`). */
export function parseSvtTabla(json: unknown, channelOf: (svtId: string) => string | null, kidsOf: (svtId: string) => boolean = () => false): Programme[] {
  const out: Programme[] = [];
  const visit = (node: any, channelHint: string | null) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, channelHint);
      return;
    }
    const hint = String(first(node, ['channel', 'channelId', 'channelName']) ?? channelHint ?? '');
    const sched = node.schedule ?? node.programLocationTable?.schedule;
    if (Array.isArray(sched)) {
      for (const e of sched) {
        const id = String(first(e, ['channel', 'channelId', 'channelName']) ?? hint).toUpperCase();
        const ch = channelOf(id);
        if (!ch) continue;
        const start = parseTime(first(e, ['broadcastStartTime', 'publicationStartTime', 'startTime', 'start', 'actualStartTime']));
        const end = parseTime(first(e, ['broadcastEndTime', 'publicationEndTime', 'endTime', 'end', 'actualEndTime']));
        const dur = parseDuration(first(e, ['duration', 'length']));
        const stop = end ?? (start != null && dur != null ? start + dur * 1000 : null);
        const title = String(first(e, ['programmeTitle', 'programTitle', 'title', 'name']) ?? '').trim();
        if (start == null || stop == null || stop <= start || !title) continue;
        const genre = first(e, ['genre', 'category', 'genres']);
        const categories = (Array.isArray(genre) ? genre : genre ? [genre] : []).map(String);
        const sub = first(e, ['episodeTitle', 'subtitle']);
        out.push({
          channel: ch,
          start,
          stop,
          title,
          subTitle: sub ? String(sub) : null,
          desc: (first(e, ['longDescription', 'description', 'shortDescription']) as string | null) ?? null,
          categories,
          kinds: kindsFor([...categories, title], kidsOf(id)),
          live: !!first(e, ['live', 'isLive']),
          rerun: !!first(e, ['rerun', 'isRerun', 'repeat']),
        });
      }
      return;
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v, hint || channelHint);
  };
  visit(json, null);
  return dedupe(out);
}

/** Samme kanal + start bare én gang; overlapp kuttes så rutenettet ikke tegner programmer oppå hverandre. */
export function dedupe(list: Programme[]): Programme[] {
  const seen = new Map<string, Programme>();
  for (const p of list) seen.set(`${p.channel}|${p.start}`, p);
  const sorted = [...seen.values()].sort((a, b) => (a.channel === b.channel ? a.start - b.start : a.channel < b.channel ? -1 : 1));
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (a.channel === b.channel && a.stop > b.start) a.stop = b.start;
  }
  return sorted.filter((p) => p.stop > p.start);
}

export const PLACEHOLDER_DESC = 'Kanalen publiserer ingen programoversikt Skjold kan hente.';

/** Plassholdere for kanaler uten tablå: blokker på `hours` timer, justert til hele timer (lokal tid = UTC her). */
export function placeholders(channel: string, name: string, from: number, to: number, hours = 2): Programme[] {
  const step = hours * 3600_000;
  const out: Programme[] = [];
  for (let t = Math.floor(from / step) * step; t < to; t += step) {
    out.push({ channel, start: t, stop: t + step, title: `${name} – direkte`, desc: PLACEHOLDER_DESC, categories: [], kinds: [] });
  }
  return out;
}

/** ÅÅÅÅ-MM-DD i Norge (Europe/Oslo) – tablå-API-ene bruker lokal dato. */
export function osloDate(ms: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

async function getJson(url: string, timeoutMs = 15_000, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)', ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** NRK: én forespørsel per dag for alle NRK-kanalene. */
export async function fetchNrkEpg(ids: Map<string, { tvgId: string; kids: boolean }>, days: string[], fetchJson = getJson): Promise<Programme[]> {
  if (!ids.size) return [];
  const list = [...ids.keys()].join(',');
  const all: Programme[] = [];
  for (const day of days) {
    const json = await fetchJson(`${NRK_PSAPI}/epg/${encodeURIComponent(list).replace(/%2C/g, ',')}?date=${day}`);
    all.push(...parseNrkEpg(json, (id) => ids.get(id)?.tvgId ?? null, (id) => !!ids.get(id)?.kids));
  }
  return dedupe(all);
}

/** SVT Tablåtjänsten (krever nøkkel). */
export async function fetchSvtEpg(ids: Map<string, { tvgId: string; kids: boolean }>, from: string, to: string, key: string, fetchJson = getJson): Promise<Programme[]> {
  if (!ids.size || !key) return [];
  const json = await fetchJson(`${SVT_TABLA}?from=${from}&to=${to}&channels=${[...ids.keys()].join(',')}&format=json`, 20_000, { Authorization: `Bearer ${key}` });
  const upper = new Map([...ids].map(([k, v]) => [k.toUpperCase(), v]));
  return parseSvtTabla(json, (id) => upper.get(id.toUpperCase())?.tvgId ?? null, (id) => !!upper.get(id.toUpperCase())?.kids);
}
