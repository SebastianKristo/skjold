/**
 * Åpen programoversikt (XMLTV) for ferdige kanaler uten eget tablå-API vi kan bruke: epgshare01 lager gratis
 * XMLTV-filer per land (samme kilde som Free-TV-listene peker på). Brukes for DR (ingen offentlig tablå-API) og for
 * SVT når serveren ikke har en nøkkel til SVTs Tablåtjänsten. Kanalene finnes på navn eller id i filen.
 */
import { gunzipSync } from 'node:zlib';
import { parseXmltv, type Programme } from './xmltv.js';
import { kindsFor } from './epg.js';
import { PRESETS } from './presets.js';

export type OpenGuideCode = 'SE1' | 'DK1';

export interface OpenGuideSpec {
  /** Landfilen hos epgshare01 */
  code: OpenGuideCode;
  /** Navn eller id-er kanalen kan ha i filen (sammenlignes uten mellomrom, tegn og «HD») */
  names: string[];
}

export const openGuideUrl = (code: OpenGuideCode) => `https://epgshare01.online/epgshare01/epg_ripper_${code}.xml.gz`;

const CACHE_MS = 6 * 3600_000;
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_TEXT = 400 * 1024 * 1024;

/** «SVT 1 HD», «SVT1 Sverige», «SVT1.se» og «svt1» blir alle «svt1». */
export function normChannelName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.(se|dk|no|fi)$/, '')
    .replace(/\b(hd|fhd|uhd|4k|sverige|sweden|danmark|denmark|norge|norway)\b/g, '')
    .replace(/[^a-z0-9æøå]/g, '');
}

export interface OpenGuideFile {
  /** Kanalene i filen (id og visningsnavn) – til feilmeldingene */
  channels: { id: string; names: string[] }[];
  /** Normalisert navn/id → kanal-id i filen */
  byName: Map<string, string>;
  /** Kanal-id i filen → programmer */
  byChannel: Map<string, Programme[]>;
}

function nameIndex(channels: { id: string; names: string[] }[]): Map<string, string> {
  const byName = new Map<string, string>();
  for (const c of channels) {
    for (const n of [c.id, ...c.names]) {
      const k = normChannelName(n);
      if (k && !byName.has(k)) byName.set(k, c.id);
    }
  }
  return byName;
}

/** Leser en XMLTV-fil (tekst) til oppslag på navn, med alle kanalene. Ren – testet. */
export function indexOpenGuide(text: string): OpenGuideFile {
  return indexOpenGuideBuffer(Buffer.from(text, 'utf8'), null);
}

const PROG_START = Buffer.from('<programme');
const PROG_END = Buffer.from('</programme>');

/**
 * Leser en XMLTV-fil uten å gjøre hele filen om til tekst: kanallisten (øverst i filen) leses, og bare programmene for
 * kanalene vi trenger, pakkes ut. Landfilene kan være flere hundre MB; slik holder minnebruken seg nær filstørrelsen.
 * `wanted` er navnelistene for kanalene vi har (null = alle kanalene). Ren – testet.
 */
export function indexOpenGuideBuffer(buf: Buffer, wanted: string[][] | null): OpenGuideFile {
  const first = buf.indexOf(PROG_START);
  const head = buf.subarray(0, first < 0 ? buf.length : first).toString('utf8');
  const channels = parseXmltv(/<tv[\s>]/.test(head) ? head : `<tv>${head}`).channels.map((c) => ({ id: c.id, names: c.names }));
  const byName = nameIndex(channels);
  const file: OpenGuideFile = { channels, byName, byChannel: new Map() };
  const keep = wanted ? new Set(wanted.map((names) => findOpenGuideChannel(file, names)).filter((x): x is string => !!x)) : null;
  for (let pos = first; pos >= 0; ) {
    const stop = buf.indexOf(PROG_END, pos);
    if (stop < 0) break;
    const end = stop + PROG_END.length;
    const tag = buf.subarray(pos, Math.min(end, pos + 400)).toString('utf8');
    const ch = /\bchannel=["']([^"']*)["']/.exec(tag)?.[1];
    if (ch && (!keep || keep.has(ch))) {
      for (const p of parseXmltv(`<tv>${buf.subarray(pos, end).toString('utf8')}</tv>`).programmes) {
        const list = file.byChannel.get(p.channel) ?? [];
        list.push(p);
        file.byChannel.set(p.channel, list);
      }
    }
    pos = buf.indexOf(PROG_START, end);
  }
  return file;
}

// Tolket og synstolket utgave av samme kanal skal ikke tas for den vanlige
const SIGN_OR_AUDIO = /tolk|teck|tegn|syn/;

/**
 * Kanal-id-en i filen for et av navnene: først likt navn, så et navn som begynner likt og ikke fortsetter med et
 * siffer («svt1» finner «svt1sverige», men «svt2» finner ikke «svt24»). Det korteste treffet vinner. Ren – testet.
 */
export function findOpenGuideChannel(file: OpenGuideFile, names: string[]): string | null {
  const keys = names.map(normChannelName).filter(Boolean);
  for (const k of keys) {
    const id = file.byName.get(k);
    if (id) return id;
  }
  let best: { key: string; id: string } | null = null;
  for (const k of keys) {
    for (const [key, id] of file.byName) {
      if (key.length <= k.length || !key.startsWith(k) || /[0-9]/.test(key[k.length]!) || SIGN_OR_AUDIO.test(key)) continue;
      if (!best || key.length < best.key.length) best = { key, id };
    }
  }
  return best?.id ?? null;
}

/** Kanaler i filen som ligner (samme forbokstaver) – vises når en kanal ikke finnes, så navnet kan rettes. */
export function similarChannels(file: OpenGuideFile, name: string, max = 6): string[] {
  const k = normChannelName(name).replace(/[0-9]+$/, '').slice(0, 3);
  if (!k) return [];
  return file.channels
    .filter((c) => [c.id, ...c.names].some((n) => normChannelName(n).includes(k)))
    .slice(0, max)
    .map((c) => (c.names[0] && c.names[0] !== c.id ? `${c.id} («${c.names[0]}»)` : c.id));
}

/** Programmene for kanalene vi har, flyttet til Skjolds tvg-id og begrenset til vinduet. Ren – testet. */
export function openGuideProgrammes(
  file: OpenGuideFile,
  wanted: { names: string[]; tvgId: string; kids: boolean }[],
  from: number,
  to: number,
): { programmes: Programme[]; missing: string[]; problems: string[] } {
  const programmes: Programme[] = [];
  const missing: string[] = [];
  const problems: string[] = [];
  for (const w of wanted) {
    const label = w.names[0] ?? w.tvgId;
    const id = findOpenGuideChannel(file, w.names);
    if (!id) {
      missing.push(label);
      const like = similarChannels(file, w.names[w.names.length - 1] ?? label);
      problems.push(`fant ikke ${label}${like.length ? ` (lignende i filen: ${like.join(', ')})` : ''}`);
      continue;
    }
    const list = (file.byChannel.get(id) ?? []).filter((p) => p.stop > from && p.start < to);
    if (!list.length) {
      missing.push(label);
      problems.push(`${label} finnes som ${id}, men uten programmer nå`);
      continue;
    }
    for (const p of list) programmes.push({ ...p, channel: w.tvgId, kinds: kindsFor(p.categories ?? [], w.kids) });
  }
  return { programmes, missing, problems };
}

export type FetchBuffer = (url: string) => Promise<Buffer>;

async function defaultFetch(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'User-Agent': 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)', Accept: '*/*' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('filen er for stor');
  return buf;
}

/** Navnelistene for de ferdige kanalene som bruker landfilen (bare de pakkes ut). */
const wantedNames = (code: OpenGuideCode) => PRESETS.filter((p) => p.openGuide?.code === code).map((p) => p.openGuide!.names);

const cache = new Map<OpenGuideCode, { at: number; file: OpenGuideFile }>();
const pending = new Map<OpenGuideCode, Promise<OpenGuideFile>>();

/** Henter og leser landfilen (bufret i 6 timer; ved feil brukes forrige utgave om den finnes). */
export async function loadOpenGuide(code: OpenGuideCode, fetchBuf: FetchBuffer = defaultFetch, nowMs = Date.now()): Promise<OpenGuideFile> {
  const hit = cache.get(code);
  if (hit && nowMs - hit.at < CACHE_MS) return hit.file;
  const running = pending.get(code);
  if (running) return running;
  const p = (async () => {
    try {
      const buf = await fetchBuf(openGuideUrl(code));
      const raw = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf, { maxOutputLength: MAX_TEXT }) : buf;
      const file = indexOpenGuideBuffer(raw, wantedNames(code));
      cache.set(code, { at: nowMs, file });
      return file;
    } catch (e) {
      if (hit) return hit.file;
      throw e;
    }
  })().finally(() => pending.delete(code));
  pending.set(code, p);
  return p;
}

/** Glemmer bufrede filer (tester). */
export const forgetOpenGuide = () => cache.clear();
