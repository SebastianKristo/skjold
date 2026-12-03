/**
 * Åpen programoversikt (XMLTV) for ferdige kanaler uten eget tablå-API vi kan bruke: epgshare01 lager gratis
 * XMLTV-filer per land (samme kilde som Free-TV-listene peker på). Brukes for DR (ingen offentlig tablå-API) og for
 * SVT når serveren ikke har en nøkkel til SVTs Tablåtjänsten. Kanalene finnes på navn eller id i filen.
 */
import { gunzipSync } from 'node:zlib';
import { parseXmltv, type Programme } from './xmltv.js';
import { kindsFor } from './epg.js';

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

/** «SVT 1 HD», «SVT1.se» og «svt1» blir alle «svt1». */
export function normChannelName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.(se|dk|no|fi)$/, '')
    .replace(/\b(hd|fhd|uhd|4k)\b/g, '')
    .replace(/[^a-z0-9æøå]/g, '');
}

export interface OpenGuideFile {
  /** Normalisert navn/id → kanal-id i filen */
  byName: Map<string, string>;
  /** Kanal-id i filen → programmer */
  byChannel: Map<string, Programme[]>;
}

/** Leser en XMLTV-fil til oppslag på navn. Ren – testet. */
export function indexOpenGuide(text: string): OpenGuideFile {
  const { channels, programmes } = parseXmltv(text);
  const byName = new Map<string, string>();
  for (const c of channels) {
    for (const n of [c.id, ...c.names]) {
      const k = normChannelName(n);
      if (k && !byName.has(k)) byName.set(k, c.id);
    }
  }
  const byChannel = new Map<string, Programme[]>();
  for (const p of programmes) {
    const list = byChannel.get(p.channel) ?? [];
    list.push(p);
    byChannel.set(p.channel, list);
  }
  return { byName, byChannel };
}

/** Programmene for kanalene vi har, flyttet til Skjolds tvg-id og begrenset til vinduet. Ren – testet. */
export function openGuideProgrammes(
  file: OpenGuideFile,
  wanted: { names: string[]; tvgId: string; kids: boolean }[],
  from: number,
  to: number,
): { programmes: Programme[]; missing: string[] } {
  const programmes: Programme[] = [];
  const missing: string[] = [];
  for (const w of wanted) {
    const id = w.names.map((n) => file.byName.get(normChannelName(n))).find(Boolean);
    const list = id ? file.byChannel.get(id) ?? [] : [];
    if (!list.length) {
      missing.push(w.names[0] ?? w.tvgId);
      continue;
    }
    for (const p of list) {
      if (p.stop <= from || p.start >= to) continue;
      programmes.push({ ...p, channel: w.tvgId, kinds: kindsFor(p.categories ?? [], w.kids) });
    }
  }
  return { programmes, missing };
}

export type FetchBuffer = (url: string) => Promise<Buffer>;

async function defaultFetch(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'User-Agent': 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)', Accept: '*/*' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('filen er for stor');
  return buf;
}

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
      const text = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf, { maxOutputLength: MAX_TEXT }).toString('utf8') : buf.toString('utf8');
      const file = indexOpenGuide(text);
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
