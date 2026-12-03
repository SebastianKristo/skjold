/**
 * HLS for Direkte-TV: lese medielister, korte dem ned til live-kanten, skrive om nøkkeladressen (AES-128) og hente
 * nøkkelen slik en vanlig HLS-spiller gjør det (hls.js i nettleseren). Brukes av «Test» (diagnose.ts) og av
 * strømmeadressene Jellyfin får fra Skjold (routes/livetv.ts → stream.ts).
 *
 * Dette er vanlig HLS-kryptering med åpen nøkkeladresse, ikke DRM. SAMPLE-AES og nøkkelformater som FairPlay/Widevine
 * røres ikke, og geosperrer omgås ikke: nøkkelen hentes fra Skjold-serveren, som står i hjemlandet.
 */
import crypto from 'node:crypto';
import type { PresetChannel } from './presets.js';

const UA = 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)';

/** Segmenter fra live-kanten Jellyfin får (ca. 40 s hos NRK) */
export const LIVE_EDGE_SEGMENTS = 10;

// ---------------------------------------------------------------- henting

export interface Fetched {
  status: number;
  url: string;
  type: string;
  body: Buffer;
}
export type Fetcher = (
  url: string,
  /** `range: false`: les bare de første `maxBytes`, men uten Range-overskrift (lister og nøkler) */
  opts?: { maxBytes?: number; userAgent?: string | null; headers?: Record<string, string>; range?: boolean },
) => Promise<Fetched>;

/**
 * Pluto TV gir feilklippet sitt («plutotv_error») i stedet for sendingen når klienten ikke ser ut som Plutos
 * nettspiller. Alt mot Pluto sendes derfor med en vanlig nettleser-brukeragent og opphavet pluto.tv.
 */
export const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export function isPlutoHost(u: string | null | undefined): boolean {
  if (!u) return false;
  try {
    return /(^|\.)(pluto\.tv|plutotv\.net)$/i.test(new URL(u).hostname);
  } catch {
    return false;
  }
}
/** Brukeragenten for en adresse: kildens egen, nettleserens mot Pluto, ellers Skjolds. */
export const userAgentFor = (url: string | null | undefined, ua?: string | null) => ua || (isPlutoHost(url) ? BROWSER_UA : UA);
/** Ekstra overskrifter mot Pluto (som fra pluto.tv) */
export const plutoOrigin = (url: string | null | undefined): Record<string, string> => (isPlutoHost(url) ? { Origin: 'https://pluto.tv', Referer: 'https://pluto.tv/' } : {});

/** Feilklippet Pluto sender når den ikke godtar økten (eller kanalen ikke sendes i landet) */
export const plutoErrorClip = (playlist: string) => /plutotv_error/i.test(playlist);

/** Overskriftene en henting sender (samme for direkte og via en annen Skjold-node). */
export function fetchHeaders(opts: Parameters<Fetcher>[1] = {}, url?: string): Record<string, string> {
  const max = opts.maxBytes ?? 2 * 1024 * 1024;
  return {
    'User-Agent': userAgentFor(url, opts.userAgent),
    Accept: '*/*',
    ...plutoOrigin(url),
    ...(opts.maxBytes && opts.range !== false ? { Range: `bytes=0-${max - 1}` } : {}),
    ...opts.headers,
  };
}

export const defaultFetcher: Fetcher = async (url, opts = {}) => {
  const res = await fetch(url, { headers: fetchHeaders(opts, url), signal: AbortSignal.timeout(10_000), redirect: 'follow' });
  return readFetched(res, res.url || url, opts.maxBytes ?? 2 * 1024 * 1024);
};

/** Leser bare starten av svaret (segmenter kan være store). */
export async function readFetched(res: Response, url: string, max: number): Promise<Fetched> {
  const chunks: Buffer[] = [];
  let n = 0;
  if (res.body) {
    const reader = res.body.getReader();
    while (n < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      n += value.length;
    }
    await reader.cancel().catch(() => undefined);
  }
  return { status: res.status, url, type: res.headers.get('content-type') ?? '', body: Buffer.concat(chunks).subarray(0, max) };
}

// ---------------------------------------------------------------- adresser

const abs = (u: string, base: string) => {
  try {
    return new URL(u, base).toString();
  } catch {
    return u;
  }
};

/**
 * Adressen uten det hemmelige: vertsnavn og sti, men spørrestrengen blir «?…» og stidelene som ser ut som tokens
 * (Akamai «hdntl=exp=…~hmac=…», lange tilfeldige strenger) blir «…». Vises i «Test» og i loggen.
 */
export function maskUrl(u: string): string {
  let x: URL;
  try {
    x = new URL(u);
  } catch {
    return u.replace(/\?.*$/, '?…');
  }
  const path = x.pathname
    .split('/')
    .map((p) => (/[=~]/.test(p) || (p.length >= 32 && /^[A-Za-z0-9_\-.+%]+$/.test(p) && /\d/.test(p) && !/\.(m3u8|ts|aac|mp4|m4s|key)$/i.test(p)) ? '…' : p))
    .join('/');
  return `${x.protocol}//${x.host}${path}${x.search ? '?…' : ''}`;
}

export const hostOf = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return '';
  }
};

// ---------------------------------------------------------------- medielister (rene – testet)

export interface HlsKey {
  method: string;
  /** Absolutt nøkkeladresse (null for METHOD=NONE) */
  uri: string | null;
  /** IV fra taggen (0x…), null = sekvensnummeret brukes */
  iv: string | null;
  keyformat: string | null;
  line: string;
}

export interface HlsSegment {
  uri: string;
  seq: number;
  duration: number;
  key: HlsKey | null;
  /** Hvilken del av listen segmentet hører til: øker med 1 for hver #EXT-X-DISCONTINUITY (reklameavbrudd hos Pluto) */
  part: number;
}

const attrsOf = (line: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of line.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)) out[m[1]!] = m[3] ?? m[2]!;
  return out;
};

export function parseKey(line: string, base: string): HlsKey {
  const a = attrsOf(line.slice(line.indexOf(':') + 1));
  const method = a.METHOD ?? 'ukjent';
  return { method, uri: a.URI ? abs(a.URI, base) : null, iv: a.IV ?? null, keyformat: a.KEYFORMAT ?? null, line };
}

/** AES-128 med vanlig nøkkel (identity) – det ffmpeg og hls.js klarer selv. Alt annet regnes som DRM. */
export const isPlainAes = (k: HlsKey | null) => !!k && k.method === 'AES-128' && (!k.keyformat || k.keyformat === 'identity');

/** Ren: leser en medieliste (segmentene, nøkkelen per segment, sekvensnummer og listetype). */
export function parseMediaPlaylist(text: string, base: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const num = (re: RegExp) => {
    const m = re.exec(text);
    return m ? Number(m[1]) : null;
  };
  const mediaSequence = num(/^#EXT-X-MEDIA-SEQUENCE:(\d+)/m) ?? 0;
  const playlistType = (/^#EXT-X-PLAYLIST-TYPE:\s*([A-Z]+)/m.exec(text)?.[1] ?? null) as 'EVENT' | 'VOD' | null;
  const segments: HlsSegment[] = [];
  let key: HlsKey | null = null;
  let duration = 0;
  let mapUri: string | null = null;
  let part = 0;
  let discontinuities = 0;
  for (const l of lines) {
    if (!l) continue;
    if (l === '#EXT-X-DISCONTINUITY') {
      discontinuities++;
      if (segments.length) part++;
    } else if (l.startsWith('#EXT-X-KEY:')) {
      const k = parseKey(l, base);
      key = k.method === 'NONE' ? null : k;
    } else if (l.startsWith('#EXTINF:')) duration = Number.parseFloat(l.slice(8)) || 0;
    else if (l.startsWith('#EXT-X-MAP:') && !mapUri) mapUri = /URI="([^"]+)"/.exec(l)?.[1] ?? null;
    else if (!l.startsWith('#')) {
      segments.push({ uri: abs(l, base), seq: mediaSequence + segments.length, duration, key, part });
      duration = 0;
    }
  }
  const keys = segments.map((s) => s.key).filter((k): k is HlsKey => !!k);
  const firstKey = keys[0] ?? key;
  const target = num(/^#EXT-X-TARGETDURATION:(\d+)/m);
  return {
    segments: segments.map((s) => s.uri),
    entries: segments,
    init: mapUri ? abs(mapUri, base) : null,
    targetDuration: target || null,
    mediaSequence,
    playlistType,
    live: !/#EXT-X-ENDLIST/.test(text),
    /** Antall #EXT-X-DISCONTINUITY (skjøter: reklameavbrudd der kodek, oppløsning og tidsstempler kan endre seg) */
    discontinuities,
    /** Selve nøkkelen (den første i listen) */
    key: firstKey,
    /** AES-128 klarer ffmpeg selv; SAMPLE-AES og nøkkelformater (FairPlay/Widevine) er DRM */
    encryption: firstKey?.method ?? null,
    drm: keys.some((k) => !isPlainAes(k)) || (!!firstKey && !isPlainAes(firstKey)),
  };
}

/** Taggene som gjelder hele listen (resten hører til segmentet som følger). */
const PLAYLIST_TAGS = new Set([
  '#EXTM3U', '#EXT-X-VERSION', '#EXT-X-TARGETDURATION', '#EXT-X-MEDIA-SEQUENCE', '#EXT-X-DISCONTINUITY-SEQUENCE', '#EXT-X-PLAYLIST-TYPE',
  '#EXT-X-INDEPENDENT-SEGMENTS', '#EXT-X-START', '#EXT-X-ALLOW-CACHE', '#EXT-X-ENDLIST', '#EXT-X-I-FRAMES-ONLY',
]);
/** Lav-latens-HLS (deler av segmenter): ffmpeg bruker dem ikke, og adressene i dem skrives ikke om – tas ut. */
const DROP_TAGS = new Set(['#EXT-X-PART', '#EXT-X-PART-INF', '#EXT-X-PRELOAD-HINT', '#EXT-X-RENDITION-REPORT', '#EXT-X-SERVER-CONTROL', '#EXT-X-SKIP']);
const tagName = (l: string) => l.replace(/:.*$/, '');

export interface RewriteOptions {
  /** Hvor mange segmenter fra live-kanten som beholdes (direkte-lister uten ENDLIST) */
  keep?: number;
  /** Ny adresse for en AES-128-nøkkel (absolutt adresse inn) */
  keyUrl?: (uri: string) => string;
  /** Ny adresse for et segment (standard: rett til kilden, absolutt) */
  segmentUrl?: (uri: string) => string;
  /** Ny adresse for init-segmentet i EXT-X-MAP (fMP4; standard: rett til kilden, absolutt) */
  mapUrl?: (uri: string) => string;
  /** Start ved live-kanten: EXT-X-START med TIME-OFFSET = −3 × målvarigheten (bare direkte-lister) */
  startAtEdge?: boolean;
}

/**
 * Ren: gjør en medieliste klar for ffmpeg i Jellyfin.
 *  - Direkte-lister kortes ned til de siste `keep` segmentene (live-kanten). NRK har 3–4 timer tidsforskyvning i listen.
 *    EXT-X-MEDIA-SEQUENCE og DISCONTINUITY-SEQUENCE justeres, så IV-en (sekvensnummeret) og tidslinjen stemmer.
 *    En EVENT-liste blir en vanlig direkte-liste (den skal ellers bare vokse).
 *  - Nøkkelen (EXT-X-KEY) som gjelder det første segmentet som beholdes, tas med (og EXT-X-MAP).
 *  - AES-128-nøkkeladresser skrives om med `keyUrl`, segmentene peker rett til kilden (eller `segmentUrl`).
 * VOD-lister (ENDLIST) kortes ikke ned.
 */
export function rewriteMediaPlaylist(text: string, base: string, opts: RewriteOptions = {}): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const head: string[] = [];
  type Entry = { tags: string[]; uri: string };
  const entries: Entry[] = [];
  let pending: string[] = [];
  for (const l of lines) {
    if (!l) continue;
    if (l.startsWith('#')) {
      const name = tagName(l);
      if (DROP_TAGS.has(name)) continue;
      if (PLAYLIST_TAGS.has(name)) head.push(l);
      else if (l.startsWith('#EXT')) pending.push(l);
      continue;
    }
    entries.push({ tags: pending, uri: l });
    pending = [];
  }
  const live = !head.some((l) => l === '#EXT-X-ENDLIST');
  const keep = opts.keep ?? LIVE_EDGE_SEGMENTS;
  let dropped = 0;
  let droppedDisc = 0;
  let carryKey: string | null = null;
  let carryMap: string | null = null;
  let kept = entries;
  if (live && entries.length > keep) {
    dropped = entries.length - keep;
    for (const e of entries.slice(0, dropped)) {
      for (const t of e.tags) {
        if (t.startsWith('#EXT-X-KEY:')) carryKey = t;
        else if (t.startsWith('#EXT-X-MAP:')) carryMap = t;
        else if (t === '#EXT-X-DISCONTINUITY') droppedDisc++;
      }
    }
    kept = entries.slice(dropped);
    const first = kept[0]!;
    const extra: string[] = [];
    if (carryMap && !first.tags.some((t) => t.startsWith('#EXT-X-MAP:'))) extra.push(carryMap);
    if (carryKey && !first.tags.some((t) => t.startsWith('#EXT-X-KEY:'))) extra.push(carryKey);
    kept = [{ tags: [...extra, ...first.tags], uri: first.uri }, ...kept.slice(1)];
  }
  const mediaSeq = Number(/^#EXT-X-MEDIA-SEQUENCE:(\d+)/m.exec(text)?.[1] ?? 0);
  const discSeq = Number(/^#EXT-X-DISCONTINUITY-SEQUENCE:(\d+)/m.exec(text)?.[1] ?? 0);
  const edge = !!opts.startAtEdge && live;
  const outHead = [
    '#EXTM3U',
    ...head.filter(
      (l) =>
        l !== '#EXTM3U' &&
        !/^#EXT-X-(MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE|ENDLIST)\b/.test(l) &&
        !(dropped && /^#EXT-X-PLAYLIST-TYPE:\s*EVENT/.test(l)) &&
        !(edge && /^#EXT-X-START:/.test(l)),
    ),
  ];
  if (edge) {
    const target = Number(/^#EXT-X-TARGETDURATION:(\d+)/m.exec(text)?.[1] ?? 0) || 6;
    outHead.push(`#EXT-X-START:TIME-OFFSET=-${3 * target},PRECISE=NO`);
  }
  outHead.push(`#EXT-X-MEDIA-SEQUENCE:${mediaSeq + dropped}`);
  if (discSeq + droppedDisc > 0) outHead.push(`#EXT-X-DISCONTINUITY-SEQUENCE:${discSeq + droppedDisc}`);
  const seg = opts.segmentUrl ?? ((u: string) => u);
  const out = [...outHead];
  for (const e of kept) {
    for (const t of e.tags) {
      if (t.startsWith('#EXT-X-KEY:')) {
        const k = parseKey(t, base);
        out.push(
          t.replace(/URI="([^"]+)"/, () => `URI="${k.uri && isPlainAes(k) && opts.keyUrl ? opts.keyUrl(k.uri) : (k.uri ?? '')}"`),
        );
      } else if (t.startsWith('#EXT-X-MAP:') && opts.mapUrl) out.push(t.replace(/URI="([^"]+)"/, (_m, u: string) => `URI="${opts.mapUrl!(abs(u, base))}"`));
      else if (/URI="/.test(t)) out.push(t.replace(/URI="([^"]+)"/g, (_m, u: string) => `URI="${abs(u, base)}"`));
      else out.push(t);
    }
    out.push(seg(abs(e.uri, base)));
  }
  if (!live) out.push('#EXT-X-ENDLIST');
  return `${out.join('\n')}\n`;
}

// ---------------------------------------------------------------- dekryptering (ren – testet)

/** IV for et segment: fra taggen (0x…), ellers sekvensnummeret som 16 byte big-endian (HLS-spesifikasjonen § 5.2). */
export function ivFor(key: Pick<HlsKey, 'iv'>, seq: number): Buffer {
  if (key.iv) {
    const hex = key.iv.replace(/^0x/i, '').padStart(32, '0').slice(-32);
    return Buffer.from(hex, 'hex');
  }
  const iv = Buffer.alloc(16);
  iv.writeBigUInt64BE(BigInt(seq), 8);
  return iv;
}

/** AES-128-CBC. Tåler en avkortet start av segmentet (bare hele blokker dekrypteres, uten utfylling). */
export function decryptAes128(data: Buffer, key: Buffer, iv: Buffer): Buffer {
  const n = data.length - (data.length % 16);
  const d = crypto.createDecipheriv('aes-128-cbc', key, iv);
  d.setAutoPadding(false);
  return Buffer.concat([d.update(data.subarray(0, n)), d.final()]);
}

// ---------------------------------------------------------------- nøkkelen

export interface KeyAttempt {
  /** «uten overskrifter» / «med Origin/Referer fra tv.nrk.no» */
  label: string;
  status: number | null;
  bytes: number;
  ok: boolean;
  error?: string;
}

export interface HeaderSet {
  label: string;
  headers: Record<string, string>;
}

/**
 * Overskriftene en nettleser sender når kringkasterens egen spiller henter nøkkelen: først ingen, så Origin/Referer fra
 * kanalens egen side (NRK: tv.nrk.no, SVT: svtplay.se, DR: dr.dk). Det samme hls.js gjør på tv.nrk.no.
 */
export function keyHeaderSets(p: Pick<PresetChannel, 'sourceUrl'> | null | undefined): HeaderSet[] {
  const sets: HeaderSet[] = [{ label: 'uten overskrifter', headers: {} }];
  if (p?.sourceUrl) {
    try {
      const o = new URL(p.sourceUrl).origin;
      sets.push({ label: `med Origin/Referer fra ${new URL(o).host}`, headers: { Origin: o, Referer: `${o}/` } });
    } catch {
      /* ugyldig kilde-side */
    }
  }
  return sets;
}

const COUNTRY: Record<string, string> = { NO: 'Norge', SE: 'Sverige', DK: 'Danmark' };

/** Hvem som leverer kanalen (til feilmeldingene). */
export function broadcaster(p: Pick<PresetChannel, 'stream' | 'group'> | null | undefined, url?: string): string {
  if (p?.stream.kind === 'nrk') return 'NRK';
  if (p?.stream.kind === 'svt') return 'SVT';
  if (p?.stream.kind === 'pluto' || (url && /(^|\.)pluto(tv)?\.(tv|net)$/i.test(hostOf(url).replace(/:\d+$/, '')))) return 'Pluto TV';
  if (p?.group === 'dk') return 'DR';
  return url ? hostOf(url) || 'Kilden' : 'Kilden';
}

/** Kort norsk forklaring når nøkkelen ikke kunne hentes, f.eks. «NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge». */
export function describeKeyFailure(attempts: KeyAttempt[], p: Pick<PresetChannel, 'stream' | 'group' | 'geo'> | null | undefined, url: string): string {
  const who = broadcaster(p, url);
  const statuses = attempts.map((a) => a.status).filter((s): s is number => s != null);
  const wrongSize = attempts.find((a) => a.status != null && a.status < 400 && a.bytes !== 16);
  if (statuses.includes(403)) return `${who} ga 403 på nøkkelen – strømmen kan bare ses fra ${p?.geo ? COUNTRY[p.geo] : 'landet den sendes i'} (eller adressen er utløpt)`;
  if (statuses.includes(401)) return `${who} ga 401 på nøkkelen – nøkkeladressen krever innlogging eller et token som har gått ut`;
  if (statuses.some((s) => s === 404 || s === 410)) return `${who} ga ${statuses.find((s) => s === 404 || s === 410)} på nøkkelen – nøkkeladressen er utløpt`;
  if (wrongSize) return `${who} svarte med ${wrongSize.bytes} byte på nøkkelen, ikke 16 – det er ingen AES-128-nøkkel`;
  if (statuses.length) return `${who} ga ${statuses[0]} på nøkkelen`;
  return `Får ikke kontakt med nøkkelserveren (${hostOf(url) || url})${attempts[0]?.error ? `: ${attempts[0].error}` : ''}`;
}

/** Hvilket overskriftsett som virket sist per vertsnavn (prøves først neste gang). */
const workingSet = new Map<string, string>();
const keyCache = new Map<string, { key: Buffer; at: number; via: string }>();
const KEY_TTL_MS = 2 * 60_000;

export function forgetKeys() {
  keyCache.clear();
  workingSet.clear();
}

export interface KeyResult {
  key: Buffer | null;
  /** Overskriftsettet som virket */
  via: string | null;
  attempts: KeyAttempt[];
  /** Norsk forklaring når nøkkelen ikke kom */
  error: string | null;
}

/**
 * Henter en AES-128-nøkkel slik en spiller gjør: uten overskrifter, så med Origin/Referer fra kanalens egen side.
 * `all: true` (diagnosen) prøver alle settene og viser alle svarene; ellers stopper den ved første som virker, og
 * bufrer nøkkelen i 2 minutter. Svaret må være nøyaktig 16 byte.
 */
export async function fetchKey(
  url: string,
  opts: { preset?: PresetChannel | null; fetcher?: Fetcher; userAgent?: string | null; all?: boolean; cache?: boolean } = {},
): Promise<KeyResult> {
  const useCache = opts.cache ?? !opts.all;
  const c = useCache ? keyCache.get(url) : undefined;
  if (c && Date.now() - c.at < KEY_TTL_MS) return { key: c.key, via: c.via, attempts: [], error: null };
  const get = opts.fetcher ?? defaultFetcher;
  const host = hostOf(url);
  let sets = keyHeaderSets(opts.preset);
  const preferred = workingSet.get(host);
  if (preferred && !opts.all) sets = [...sets.filter((s) => s.label === preferred), ...sets.filter((s) => s.label !== preferred)];
  const attempts: KeyAttempt[] = [];
  let found: { key: Buffer; via: string } | null = null;
  for (const s of sets) {
    try {
      const r = await get(url, { maxBytes: 4096, range: false, userAgent: opts.userAgent, headers: s.headers });
      const ok = r.status >= 200 && r.status < 300 && r.body.length === 16;
      attempts.push({ label: s.label, status: r.status, bytes: r.body.length, ok });
      if (ok && !found) found = { key: Buffer.from(r.body), via: s.label };
    } catch (e: any) {
      attempts.push({ label: s.label, status: null, bytes: 0, ok: false, error: e?.name === 'TimeoutError' ? 'svarte ikke i tide' : String(e?.message ?? e) });
    }
    if (found && !opts.all) break;
  }
  if (found) {
    workingSet.set(host, found.via);
    if (useCache || opts.all) keyCache.set(url, { ...found, at: Date.now() });
    return { key: found.key, via: found.via, attempts, error: null };
  }
  return { key: null, via: null, attempts, error: describeKeyFailure(attempts, opts.preset, url) };
}

// ---------------------------------------------------------------- status per kanal (vises i innstillingene)

export interface StreamProblem {
  message: string;
  at: string;
}
const problems = new Map<string, StreamProblem>();

export function setStreamProblem(channelId: string, message: string | null) {
  if (message) problems.set(channelId, { message, at: new Date().toISOString() });
  else problems.delete(channelId);
}
export const streamProblem = (channelId: string): StreamProblem | null => problems.get(channelId) ?? null;
