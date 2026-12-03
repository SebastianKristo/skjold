/**
 * Kanallogoer for Direkte-TV (docs/DIREKTE-TV.md § Kanallogoer). Logoene hentes når serveren kjører – de ligger aldri
 * i repoet – og bufres i bildebufferen. Klientene og Jellyfin får dem gjennom Skjolds bildeproxy
 * (`/api/images/livetv/<kanal>`), så kanalen i Jellyfin får samme bilde som Skjold viser.
 *
 * Kildene, i rekkefølge:
 *  1. `tvg-logo` fra kildens egen M3U-liste (egne kilder, Free-TV, iptv-org-lister)
 *  2. Plutos kanalliste (`colorLogoPNG`) for Pluto-kanalene
 *  3. iptv-orgs åpne database (`iptv-org.github.io/api/logos.json`): først `tvg-id` (f.eks. «NRK1.no»), så kanalnavnet
 *     mot id-en i landet kanalen sendes fra
 *
 * Hver logo får en bakgrunnsfarge (`logoBackground`) så lyse logoer er lesbare på mørk bakgrunn: logoer med egen
 * bakgrunn får sin egen kantfarge, lyse logoer på gjennomsiktig bakgrunn kanalens farge (eller mørk grå), mørke og
 * fargede logoer en lys brikke. Fargen regnes ut med ffmpeg (32×32 RGBA) når logoen lastes ned.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, paths } from '../config.js';
import { run as exec } from '../library/probe.js';
import { fetchRemoteImage, type FetchedImage } from '../util/remoteImage.js';
import { presetById } from './presets.js';
import { activeChannels, channels, internalBase, meta, setMeta, type ChannelRow } from './store.js';
import { netFor } from './net.js';
import { findPlutoChannel, isPlutoUrl, plutoChannelId, plutoChannels } from './pluto.js';

export const IPTV_ORG_LOGOS = 'https://iptv-org.github.io/api/logos.json';
/** Eldre form av databasen (kanaler med `logo`-felt) – brukes når logos.json ikke svarer */
export const IPTV_ORG_CHANNELS = 'https://iptv-org.github.io/api/channels.json';

const DAY = 86400_000;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
/** Lys brikke for mørke og fargede logoer på gjennomsiktig bakgrunn */
export const LIGHT_CHIP = '#F4F2EC';
/** Mørk brikke for lyse logoer når kanalen ikke har egen farge */
export const DARK_CHIP = '#232328';

// ---------------------------------------------------------------- iptv-org (rene lesere – testet)

/** Ren: iptv-orgs logos.json ([{ channel, feed, tags, width, height, format, url }]) eller eldre channels.json ([{ id, logo }]) → kanal-id → beste logo. */
export function parseIptvOrgLogos(json: unknown): Map<string, string> {
  const list: any[] = Array.isArray(json) ? json : [];
  const best = new Map<string, { url: string; score: number }>();
  for (const e of list) {
    const channel = typeof e?.channel === 'string' ? e.channel : typeof e?.id === 'string' && typeof e?.logo === 'string' ? e.id : null;
    const url = typeof e?.url === 'string' ? e.url : typeof e?.logo === 'string' ? e.logo : null;
    if (!channel || !url || !/^https?:\/\//i.test(url)) continue;
    const format = String(e.format ?? '').toUpperCase() || (/\.svg(\?|$)/i.test(url) ? 'SVG' : '');
    // SVG kan ikke vises av alle klientene (og ikke leses av ffmpeg) – bare punktgrafikk
    if (format === 'SVG' || /\.svg(\?|$)/i.test(url)) continue;
    const w = Number(e.width) || 0;
    const h = Number(e.height) || 0;
    let score = 0;
    if (e.feed == null) score += 100; // hovedkanalen, ikke en regional variant
    if (w && h && w >= h) score += 50; // liggende logo passer i brikken
    if (w >= 150 && w <= 1200) score += 20;
    if (format === 'PNG') score += 10;
    else if (format === 'WEBP') score += 5;
    const key = channel.toLowerCase();
    const old = best.get(key);
    if (!old || score > old.score) best.set(key, { url, score });
  }
  return new Map([...best].map(([k, v]) => [k, v.url]));
}

/** Ren: navnet som nøkkel («NRK Tegnspråk» → «nrktegnsprak», «NRK1.no» → «nrk1»). */
export function logoKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/\.[a-z]{2}$/, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/\((\d{3,4}p|hd|sd|uhd)\)/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Ren: logoen for en kanal i iptv-org-databasen. Først `tvg-id` (iptv-org-listene bruker deres egne id-er, med
 * eventuell «@feed»), så kanalnavnet mot id-ene i landet (`.no`, `.se` …). Uten land brukes navnet bare når det er entydig.
 */
export function iptvOrgLogoFor(db: Map<string, string>, ch: { tvgId?: string | null; name: string; country?: string | null; ids?: string[] }): string | null {
  for (const id of ch.ids ?? []) {
    const hit = db.get(id.toLowerCase());
    if (hit) return hit;
  }
  const tvg = (ch.tvgId ?? '').toLowerCase().replace(/@.*$/, '');
  if (tvg && db.has(tvg)) return db.get(tvg)!;
  const key = logoKey(ch.name);
  if (!key) return null;
  const cc = ch.country?.toLowerCase() ?? null;
  const hits: string[] = [];
  for (const [id, url] of db) {
    if (logoKey(id) !== key) continue;
    if (cc && id.endsWith(`.${cc}`)) return url;
    hits.push(url);
  }
  return !cc && hits.length === 1 ? hits[0]! : null;
}

/** iptv-org-id-ene for de ferdige kanalene (navnet prøves også, se iptvOrgLogoFor). */
export const PRESET_LOGO_IDS: Record<string, string[]> = {
  nrk1: ['NRK1.no'],
  nrk2: ['NRK2.no'],
  nrk3: ['NRK3.no'],
  nrksuper: ['NRKSuper.no'],
  nrk1_tegnspraak: ['NRKTegnsprak.no', 'NRK1Tegnsprak.no'],
  svt1: ['SVT1.se'],
  svt2: ['SVT2.se'],
  svtbarn: ['SVTBarn.se'],
  kunskapskanalen: ['Kunskapskanalen.se'],
  svt24: ['SVT24.se'],
  dr1: ['DR1.dk'],
  dr2: ['DR2.dk'],
  drramasjang: ['DRRamasjang.dk'],
  folketinget: ['TVfromtheDanishParliament.dk', 'Folketinget.dk'],
  tvsyd: ['TVSYD.dk', 'TVSyd.dk'],
  tv2bornholm: ['TV2Bornholm.dk'],
  'dw-en': ['DWEnglish.de', 'DW.de'],
  'france24-en': ['France24English.fr', 'France24.fr'],
  'france24-fr': ['France24French.fr', 'France24.fr'],
  'aljazeera-en': ['AlJazeeraEnglish.qa'],
  nhkworld: ['NHKWorldJapan.jp'],
};

// ---------------------------------------------------------------- bakgrunnsfarge (ren – testet)

export interface LogoTone {
  /** Kanten er ugjennomsiktig: logoen har sin egen bakgrunn */
  opaque: boolean;
  /** Snittfargen langs kanten (#RRGGBB) */
  edge: string;
  /** Lysstyrken (0–1) på det synlige innholdet, null når bildet er tomt */
  luminance: number | null;
}

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Ren: leser et RGBA-bilde (w×h) – kantfarge, om kanten er gjennomsiktig og lysstyrken på innholdet. */
export function analyzeRgba(px: Buffer, w: number, h: number): LogoTone {
  let edgeN = 0;
  let edgeOpaque = 0;
  let er = 0;
  let eg = 0;
  let eb = 0;
  let lw = 0;
  let ls = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (i + 3 >= px.length) break;
      const r = px[i]!;
      const g = px[i + 1]!;
      const b = px[i + 2]!;
      const a = px[i + 3]!;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        edgeN++;
        if (a >= 200) {
          edgeOpaque++;
          er += r;
          eg += g;
          eb += b;
        }
      }
      if (a >= 128) {
        const wgt = a / 255;
        lw += wgt;
        ls += wgt * lum(r, g, b);
      }
    }
  }
  const opaque = edgeN > 0 && edgeOpaque / edgeN >= 0.9;
  const n = Math.max(1, edgeOpaque);
  return { opaque, edge: `#${hex2(er / n)}${hex2(eg / n)}${hex2(eb / n)}`, luminance: lw > 0 ? ls / lw : null };
}

/** Ren: bakgrunnen logoen vises på. Egen bakgrunn → kantfargen; lys logo → kanalens farge (eller mørk); ellers lys brikke. */
export function chipBackground(t: LogoTone, channelColor: string | null): string {
  if (t.opaque) return t.edge;
  if (t.luminance != null && t.luminance > 0.62) return channelColor ?? DARK_CHIP;
  return LIGHT_CHIP;
}

/** Leser logoen som 32×32 RGBA med ffmpeg (null når ffmpeg ikke kan lese den). */
export async function toneOf(file: string): Promise<LogoTone | null> {
  try {
    const { stdout, code } = await exec(
      config.ffmpeg,
      ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=32:32,format=rgba', '-f', 'rawvideo', 'pipe:1'],
      { timeoutMs: 15_000, maxBuffer: 64 * 1024 },
    );
    if (code !== 0 || stdout.length < 32 * 32 * 4) return null;
    return analyzeRgba(stdout, 32, 32);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- bufferen

export interface LogoInfo {
  /** Adressen logoen ble hentet fra (null = ingen funnet) */
  src: string | null;
  /** Filnavnet i bildebufferen */
  file: string | null;
  type: string | null;
  bg: string | null;
  /** Versjon i adressen (endres når logoen endres) */
  v: string | null;
  /** Hvor logoen kom fra: «m3u», «pluto» eller «iptv-org» */
  from: string | null;
  at: number;
  error?: string | null;
}

const logoDir = () => path.join(paths.images, 'livetv');
const allLogos = () => meta<Record<string, LogoInfo>>('logos', {});

/** Logoen Skjold har for kanalen (bare når filen faktisk finnes). */
export function logoOf(channelId: string): LogoInfo | null {
  const info = allLogos()[channelId];
  if (!info?.file) return null;
  return fs.existsSync(path.join(logoDir(), info.file)) ? info : null;
}

export function logoFile(channelId: string): { file: string; type: string; v: string } | null {
  const info = logoOf(channelId);
  return info ? { file: path.join(logoDir(), info.file!), type: info.type ?? 'image/png', v: info.v ?? '' } : null;
}

/** Adressen klientene bruker (relativ) – null når Skjold ikke har logoen. */
export function logoUrlOf(channelId: string): string | null {
  const info = logoOf(channelId);
  return info ? `/api/images/livetv/${encodeURIComponent(channelId)}?v=${info.v}` : null;
}

/** Adressen Jellyfin henter kanalbildet fra (samme bilde, via den interne adressen). */
export function jellyfinLogoUrl(channelId: string): string | null {
  const rel = logoUrlOf(channelId);
  return rel ? `${internalBase()}${rel}` : null;
}

export function logoBackgroundOf(channelId: string): string | null {
  return logoOf(channelId)?.bg ?? null;
}

// ---------------------------------------------------------------- henting

export interface LogoDeps {
  /** iptv-org-databasen (kanal-id → logo); null = ikke tilgjengelig */
  iptvOrg: () => Promise<Map<string, string> | null>;
  /** Plutos logo for en Pluto-kanal (null = ikke en Pluto-kanal / ikke funnet) */
  pluto: (row: ChannelRow) => Promise<string | null>;
  fetchImage: (url: string) => Promise<FetchedImage>;
  tone: (file: string) => Promise<LogoTone | null>;
}

const iptvCacheFile = () => path.join(config.dataDir, 'cache', 'livetv-iptv-org-logos.json');
let iptvMem: { at: number; db: Map<string, string> } | null = null;

/** iptv-org-databasen, bufret på disk i 7 dager. Kan slås av med SKJOLD_IPTV_ORG_LOGOS= (tom). */
async function loadIptvOrg(): Promise<Map<string, string> | null> {
  const src = process.env.SKJOLD_IPTV_ORG_LOGOS ?? IPTV_ORG_LOGOS;
  if (!src) return null;
  if (iptvMem && Date.now() - iptvMem.at < 7 * DAY) return iptvMem.db;
  const file = iptvCacheFile();
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 7 * DAY) {
      const db = new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>));
      iptvMem = { at: st.mtimeMs, db };
      return db;
    }
  } catch {
    /* ingen buffer ennå */
  }
  const fetchJson = async (url: string) => {
    const res = await fetch(url, { headers: { 'User-Agent': 'SkjoldMedia/1', Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`iptv-org svarte ${res.status}`);
    return res.json();
  };
  let db: Map<string, string> | null = null;
  try {
    db = parseIptvOrgLogos(await fetchJson(src));
    if (!db.size && src === IPTV_ORG_LOGOS) db = parseIptvOrgLogos(await fetchJson(IPTV_ORG_CHANNELS));
  } catch {
    // Bruk en gammel buffer heller enn ingenting
    try {
      db = new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>));
    } catch {
      db = null;
    }
  }
  if (db?.size) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(Object.fromEntries(db)));
    iptvMem = { at: Date.now(), db };
  }
  return db;
}

async function plutoLogo(row: ChannelRow): Promise<string | null> {
  const preset = presetById(row.preset_id);
  const net = netFor(row);
  if (preset?.stream.kind === 'pluto') return (await findPlutoChannel(preset.stream.names, net)).logo;
  if (isPlutoUrl(row.stream_url)) {
    const id = plutoChannelId(row.stream_url);
    if (!id) return null;
    return (await plutoChannels(net)).find((c) => c.id === id)?.logo ?? null;
  }
  return null;
}

const defaultDeps: LogoDeps = {
  iptvOrg: loadIptvOrg,
  pluto: plutoLogo,
  fetchImage: (url) => fetchRemoteImage(url, { maxBytes: MAX_LOGO_BYTES, timeoutMs: 20_000 }),
  tone: toneOf,
};

/** Adressene vi prøver for en kanal, i rekkefølge. */
export async function logoCandidates(row: ChannelRow, deps: LogoDeps): Promise<{ url: string; from: string }[]> {
  const out: { url: string; from: string }[] = [];
  const preset = presetById(row.preset_id);
  if (!preset && row.logo && /^https?:\/\//i.test(row.logo)) out.push({ url: row.logo, from: 'm3u' });
  const p = await deps.pluto(row).catch(() => null);
  if (p) out.push({ url: p, from: 'pluto' });
  const db = await deps.iptvOrg().catch(() => null);
  if (db) {
    const hit = iptvOrgLogoFor(db, { tvgId: preset ? null : row.tvg_id, name: preset?.name ?? row.name, country: preset?.geo ?? null, ids: PRESET_LOGO_IDS[preset?.id ?? ''] });
    if (hit) out.push({ url: hit, from: 'iptv-org' });
  }
  return out.filter((c, i) => out.findIndex((x) => x.url === c.url) === i);
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/bmp': 'bmp' };

/** Henter og bufrer logoen for én kanal. */
export async function fetchLogo(row: ChannelRow, deps: LogoDeps = defaultDeps): Promise<LogoInfo> {
  const preset = presetById(row.preset_id);
  const errors: string[] = [];
  for (const c of await logoCandidates(row, deps)) {
    try {
      const img = await deps.fetchImage(c.url);
      if (!img.bytes.length) throw new Error('tomt bilde');
      const hash = crypto.createHash('sha1').update(img.bytes).digest('hex');
      const file = `${hash}.${EXT[img.contentType] ?? 'png'}`;
      const full = path.join(logoDir(), file);
      fs.mkdirSync(logoDir(), { recursive: true });
      if (!fs.existsSync(full)) fs.writeFileSync(full, img.bytes);
      const tone = await deps.tone(full);
      const bg = tone ? chipBackground(tone, preset?.color ?? null) : LIGHT_CHIP;
      return { src: c.url, file, type: img.contentType, bg, v: hash.slice(0, 10), from: c.from, at: Date.now(), error: null };
    } catch (e: any) {
      errors.push(`${c.from}: ${e?.message ?? e}`);
    }
  }
  return { src: null, file: null, type: null, bg: null, v: null, from: null, at: Date.now(), error: errors.join('; ') || 'ingen logo funnet' };
}

let running: Promise<boolean> | null = null;
let lastRun = 0;

/** Er automatisk henting slått av (testene, eller SKJOLD_LIVETV_LOGOS=off)? */
export const logosDisabled = () => /^(0|off|false|nei)$/i.test(process.env.SKJOLD_LIVETV_LOGOS ?? '');

/**
 * Henter logoer for kanalene som mangler (eller er eldre enn 7 dager; uten treff prøves det igjen etter 12 timer).
 * Gir true når noe er endret (da må Jellyfin lese spillelisten på nytt for å få bildene).
 */
export function refreshLogos(opts: { force?: boolean; deps?: LogoDeps; all?: boolean } = {}): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    const deps = opts.deps ?? defaultDeps;
    const rows = opts.all ? channels() : activeChannels();
    const logos = allLogos();
    let changed = false;
    const todo = rows.filter((r) => {
      if (opts.force) return true;
      const info = logos[r.id];
      if (!info) return true;
      if (info.file && !fs.existsSync(path.join(logoDir(), info.file))) return true;
      return Date.now() - info.at > (info.file ? 7 * DAY : 12 * 3600_000);
    });
    // Fire om gangen – iptv-org og kringkasterne tåler det fint
    for (let i = 0; i < todo.length; i += 4) {
      const batch = todo.slice(i, i + 4);
      const got = await Promise.all(batch.map((r) => fetchLogo(r, deps).catch((e) => ({ src: null, file: null, type: null, bg: null, v: null, from: null, at: Date.now(), error: String(e?.message ?? e) }) as LogoInfo)));
      batch.forEach((r, j) => {
        const old = logos[r.id];
        const info = got[j]!;
        // Feilet hentingen, men vi har en logo fra før: behold den
        if (!info.file && old?.file && fs.existsSync(path.join(logoDir(), old.file))) {
          logos[r.id] = { ...old, at: Date.now(), error: info.error };
          return;
        }
        if (old?.v !== info.v || old?.bg !== info.bg) changed = true;
        logos[r.id] = info;
      });
    }
    // Kanaler som er fjernet
    const known = new Set(channels().map((c) => c.id));
    for (const id of Object.keys(logos)) if (!known.has(id)) delete logos[id];
    setMeta('logos', logos);
    lastRun = Date.now();
    return changed;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Skal logoene sjekkes nå (én gang i døgnet, og etter oppstart)? */
export const logosDue = () => !logosDisabled() && !running && Date.now() - lastRun > DAY;

/** Status for admin: hvor mange kanaler har logo, og feil for dem som mangler. */
export function logoStatus() {
  const logos = allLogos();
  const rows = activeChannels();
  return {
    withLogo: rows.filter((r) => logoOf(r.id)).length,
    channels: rows.length,
    missing: rows.filter((r) => !logoOf(r.id)).map((r) => ({ id: r.id, name: r.name, error: logos[r.id]?.error ?? null })),
  };
}
