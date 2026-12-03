/**
 * Planlagte opptak (DVR) for Direkte-TV (docs/DIREKTE-TV.md § Opptak). Privat opptak av gratis-TV til eget bruk, slik
 * en PVR gjør: ingen DRM-omgåelse og ingen deling.
 *
 * Skjold tar opp selv (ikke Jellyfins DVR): ffmpeg kopierer strømmen (`-c copy`) fra Skjolds egen kanaladresse
 * (`feed/ch/<kanal>.m3u8` – samme medieliste og AES-128-nøkkel som Jellyfin får, kortet ned til live-kanten) til en
 * `.ts`-fil i opptaksmappen. Stopper ffmpeg før tiden (utløpt token, reklameskjøt hos Pluto, nettfeil), startes den
 * igjen, og delene skjøtes. Etterpå:
 *  1. `.nfo` (tittel, omtale, dato) og bilde ved siden av filen, og Jellyfin skanner mappen (biblioteket «Opptak»)
 *  2. reklamedeteksjon (commercials.ts) → segmenter av typen «commercial»
 *  3. komprimering når den er valgt (compress.ts): HEVC/H.264 til en målstørrelse per time, én om gangen, etter
 *     reklamedeteksjonen (som får originalen); originalen byttes ut først når den nye filen er sjekket
 *  4. «behold de siste N / slett etter X dager» for serien
 *
 * Regler: «program» (én sending), «series» (alle sendinger med samme tittel på kanalen – eller alle kanaler –,
 * eventuelt bare nye og bare i et tidsrom) og «manual» (kanal, start og slutt, én gang eller gjentatt: daglig, ukedager,
 * ukentlig). Buffer før og etter (standard 1 og 5 minutter).
 *
 * Opptaksmaskinen (docs/DIREKTE-TV.md § Opptak): hvert opptak har en kvalitet («Beste», 1080p, 720p, 540p, «Spar
 * plass»). Skjold velger varianten i kringkasterens hovedliste med høyest oppløsning som ikke overstiger valget
 * (`pickVariant` i m3u.ts) og kopierer den uten omkoding. ffmpeg skriver delene som HLS (segmenter + `index.m3u8`), så et
 * opptak som pågår kan ses fra start; når det er ferdig, skjøtes segmentene til én `.ts`-fil. En grense for hvor mange
 * opptak som kan gå samtidig gir konfliktvarsler, og diskplassen regnes om til timer i standardkvaliteten.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { db, all, get, run, tx } from '../db.js';
import { config } from '../config.js';
import { newId, now as nowIso } from '../util/misc.js';
import { recordAlert } from '../admin/alerts.js';
import { channelById, feedUrl, meta, setMeta, sourceById, type ChannelRow } from './store.js';
import { relayFor } from './net.js';
import { viaSkjold } from './resolve.js';
import { detectCommercials, hasComskip, type Break } from './commercials.js';
import { bytesPerHourOf, isRecQuality, variantHeight, type RecQuality } from './m3u.js';
import {
  COMPRESS_LABEL, CUSTOM_MB_MAX, CUSTOM_MB_MIN, DEFAULT_CUSTOM_MB, compressFile, compressedBytesPerHour, encoderAttempts, isCompressMode, targetBytesPerHour, tempPathFor,
  type CompressCodec, type CompressMode, type EncoderAttempt,
} from './compress.js';
import { getSettings } from '../settings.js';
import { hwFallback, missingRenderDevice, parseFfmpegLog } from '../engine/jellyfin/transcode.js';
import { encoderSet } from '../admin/capabilities.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS dvr_rules (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,                  -- 'series' (program og manuelle opptak har ingen regel)
    channel_id TEXT NOT NULL,            -- Skjold-kanalen (forhåndsvalg-id eller c_…)
    title TEXT NOT NULL,
    new_only INTEGER NOT NULL DEFAULT 0,
    pre_pad INTEGER NOT NULL DEFAULT 1,  -- minutter
    post_pad INTEGER NOT NULL DEFAULT 5,
    keep_count INTEGER,                  -- behold de siste N (null = alle)
    keep_days INTEGER,                   -- slett etter X dager (null = aldri)
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS dvr_recordings (
    id TEXT PRIMARY KEY,
    rule_id TEXT,
    kind TEXT NOT NULL,                  -- 'program' | 'series' | 'manual'
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    program_id TEXT,
    title TEXT NOT NULL,
    episode_title TEXT,
    overview TEXT,
    image_url TEXT,
    is_repeat INTEGER NOT NULL DEFAULT 0,
    start TEXT NOT NULL,                 -- sendingen (ISO)
    "end" TEXT NOT NULL,
    pre_pad INTEGER NOT NULL DEFAULT 1,
    post_pad INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL,                -- 'scheduled' | 'recording' | 'done' | 'failed' | 'cancelled'
    error TEXT,
    file TEXT,
    parts TEXT,                          -- JSON: delfilene mens opptaket pågår
    size INTEGER,
    restarts INTEGER NOT NULL DEFAULT 0,
    commercial_status TEXT,              -- 'pending' | 'running' | 'done' | 'failed' | 'off'
    commercial_tool TEXT,
    commercials TEXT,                    -- JSON: [{ start, end }]
    jf_item_id TEXT,
    season INTEGER, episode INTEGER,
    created_by TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS dvr_recordings_status ON dvr_recordings(status, start);
`);

/** Nye kolonner (additivt: eldre databaser får dem ved oppstart). */
function addColumns(table: string, cols: Record<string, string>) {
  const have = new Set(all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name));
  for (const [name, def] of Object.entries(cols)) if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
}
addColumns('dvr_rules', {
  quality: 'TEXT', // null = standardkvaliteten
  time_from: 'TEXT', // serie: bare sendinger som starter i tidsrommet («18:00»–«23:59», lokal tid)
  time_to: 'TEXT',
  repeat: 'TEXT', // manuell: 'daily' | 'weekdays' | 'weekly'
  start_time: 'TEXT', // manuell: «19:00» (lokal tid)
  duration_min: 'INTEGER',
  weekday: 'INTEGER', // manuell ukentlig: 0 = søndag … 6 = lørdag
  first_date: 'TEXT', // manuell: første dag («2026-12-02»)
  compress: 'TEXT', // komprimering: 'off' | 'small' | 'medium' | 'custom' (null = standarden)
  compress_mb: 'INTEGER', // egendefinert: MB per time
});
addColumns('dvr_recordings', {
  quality: 'TEXT', // ønsket kvalitet (null = standardkvaliteten)
  resolution: 'TEXT', // varianten som ble tatt opp («1280x720»)
  bandwidth: 'INTEGER', // variantens BANDWIDTH (bit/s)
  keep_forever: 'INTEGER NOT NULL DEFAULT 0', // «Behold for alltid»: sletteregelen hopper over den
  compress: 'TEXT', // komprimering: 'off' | 'small' | 'medium' | 'custom' (null = standarden)
  compress_mb: 'INTEGER', // egendefinert: MB per time
  compress_status: 'TEXT', // 'pending' | 'running' | 'done' | 'failed' | 'skipped' (null = ikke komprimert)
  compress_progress: 'REAL', // 0–1 mens den går
  compress_error: 'TEXT',
  compress_encoder: 'TEXT', // koderen som ble brukt («hevc_vaapi», «libx264» …)
  original_size: 'INTEGER', // størrelsen før komprimeringen
  compressed_at: 'TEXT',
  compress_height: 'INTEGER', // høyden etter komprimeringen (skalert ned når bitraten ble for lav)
});

const MIN = 60_000;

// ---------------------------------------------------------------- innstillinger

export interface DvrSettings {
  /** Opptaksmappen (Jellyfin skanner den som biblioteket «Opptak») */
  folder: string;
  prePad: number;
  postPad: number;
  /** Reklamedeteksjon etter opptaket: comskip (med ffmpeg som reserve), bare ffmpeg, eller av */
  commercials: 'auto' | 'ffmpeg' | 'off';
  /** Standardkvaliteten (kan overstyres per opptak og per regel) */
  quality: RecQuality;
  /** Høyst så mange opptak samtidig (0 = ingen grense) */
  maxConcurrent: number;
  /** Komprimering etter opptaket (standard for nye opptak; kan overstyres per opptak og per regel) */
  compress: CompressMode;
  /** «Egendefinert»: MB per time */
  compressMbPerHour: number;
  /** Kodek: Automatisk (HEVC når maskinvaren kan, ellers H.264), H.265 eller H.264 */
  compressCodec: CompressCodec;
}
export const DEFAULT_FOLDER = () => process.env.SKJOLD_RECORDINGS_DIR || '/media/opptak';
export const DEFAULT_MAX_CONCURRENT = 2;
export function dvrSettings(): DvrSettings {
  return {
    folder: DEFAULT_FOLDER(), prePad: 1, postPad: 5, commercials: 'auto', quality: 'best', maxConcurrent: DEFAULT_MAX_CONCURRENT,
    compress: 'off', compressMbPerHour: DEFAULT_CUSTOM_MB, compressCodec: 'auto',
    ...meta<Partial<DvrSettings>>('dvr', {}),
  };
}
export function setDvrSettings(patch: Partial<DvrSettings>) {
  setMeta('dvr', { ...dvrSettings(), ...patch });
}

/** Sjekker at mappen kan brukes (lages om den mangler, og må være skrivbar). Kaster en norsk feil som sier hva som er galt. */
export function checkFolder(folder: string): string {
  if (!path.isAbsolute(folder)) throw new Error('Opptaksmappen må være en full sti (f.eks. /media/opptak)');
  const abs = path.resolve(folder);
  try {
    fs.mkdirSync(abs, { recursive: true });
    const probe = path.join(abs, `.skjold-skrivetest-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
  } catch (e) {
    throw new Error(explainFolderError(abs, e));
  }
  return abs;
}

const exists = (p: string) => {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
};

/** Er stien på et filsystem som er montert skrivebeskyttet (Docker-stier med «:ro»)? */
export function mountedReadOnly(p: string, mounts = readMounts()): boolean {
  let best: { at: string; ro: boolean } | null = null;
  for (const m of mounts) {
    const inside = p === m.at || p.startsWith(m.at === '/' ? '/' : m.at + '/');
    if (inside && (!best || m.at.length > best.at.length)) best = m;
  }
  return !!best?.ro;
}

function readMounts(): { at: string; ro: boolean }[] {
  try {
    return fs
      .readFileSync('/proc/mounts', 'utf8')
      .split('\n')
      .map((l) => l.split(' '))
      .filter((f) => f.length >= 4)
      .map((f) => ({ at: f[1]!.replace(/\\040/g, ' '), ro: f[3]!.split(',').includes('ro') }));
  } catch {
    return [];
  }
}

/** Forklarer på norsk hvorfor Skjold ikke får lage eller skrive i opptaksmappen. */
export function explainFolderError(abs: string, e: unknown, mounts = readMounts()): string {
  const code = (e as NodeJS.ErrnoException)?.code ?? '';
  // En lenke som peker til noe som ikke finnes
  try {
    if (fs.lstatSync(abs).isSymbolicLink() && !exists(abs)) return `${abs} er en lenke til ${fs.readlinkSync(abs)}, som ikke finnes. Velg en annen opptaksmappe, eller lag mappen den peker til.`;
  } catch {
    /* finnes ikke */
  }
  // Nærmeste mappe over som finnes
  let parent = abs;
  while (!exists(parent) && path.dirname(parent) !== parent) parent = path.dirname(parent);
  const missing = !exists(abs);
  const readOnly = code === 'EROFS' || mountedReadOnly(missing ? parent : abs, mounts);
  const fix = 'Legg til opptaksmappen som egen skrivbar sti i containeren (Unraid: «Opptak (Direkte-TV)» → /media/opptak; Docker Compose: MEDIA_OPPTAK_DIR), eller velg en annen mappe under Innstillinger › Direkte-TV › Opptak.';
  if (missing && readOnly) return `${abs} finnes ikke, og Skjold kan ikke lage den fordi ${parent} er skrivebeskyttet. ${fix}`;
  if (readOnly) return `${abs} er skrivebeskyttet (montert som «ro»). Gjør stien skrivbar i containeren (Unraid: Edit › stien › «Access Mode: Read/Write»; Docker Compose: fjern «:ro»), eller velg en annen mappe under Innstillinger › Direkte-TV › Opptak.`;
  if (code === 'ENOSPC') return `Det er ikke mer plass der opptakene lagres (${abs}).`;
  if (code === 'EACCES' || code === 'EPERM') return `Skjold har ikke skrivetilgang til ${missing ? parent : abs}. Sjekk eier og rettigheter på mappen på verten (Unraid: nobody:users).`;
  if (missing) return `${abs} finnes ikke, og Skjold får ikke lage den (${code || (e as Error)?.message || 'ukjent feil'}). ${fix}`;
  return `Skjold får ikke skrive i ${abs}: ${(e as Error)?.message ?? e}`;
}

/** Reservemappen når den valgte ikke kan brukes: i datamappen (/config i Docker), som Jellyfin i samme container også ser. */
export const FALLBACK_FOLDER = () => path.join(config.dataDir, 'opptak');
/** Reservemappen brukes bare når det er minst så mye ledig plass der */
const FALLBACK_MIN_FREE = 5 * 1024 ** 3;

export interface RecFolder {
  /** Mappen opptakene faktisk lagres i nå */
  folder: string;
  /** Mappen som er valgt i innstillingene */
  configured: string;
  /** true = den valgte kunne ikke brukes, så opptakene går til reservemappen */
  fallback: boolean;
  /** Hvorfor den valgte mappen ikke kan brukes (null = alt i orden) */
  problem: string | null;
}
let folderCache: { at: number; value: RecFolder } | null = null;

/** Mappen opptakene skal i: den valgte, eller reservemappen i datamappen hvis den valgte ikke kan brukes. */
export function recordingsFolder(force = false): RecFolder {
  const configured = dvrSettings().folder;
  if (!force && folderCache && folderCache.value.configured === configured && Date.now() - folderCache.at < 60_000) return folderCache.value;
  let value: RecFolder;
  try {
    value = { folder: checkFolder(configured), configured, fallback: false, problem: null };
  } catch (e) {
    const problem = (e as Error).message;
    value = { folder: path.resolve(configured), configured, fallback: false, problem };
    const fb = FALLBACK_FOLDER();
    if (path.resolve(fb) !== path.resolve(configured)) {
      try {
        const abs = checkFolder(fb);
        const s = fs.statfsSync(abs);
        if (s.bavail * s.bsize >= FALLBACK_MIN_FREE) value = { folder: abs, configured, fallback: true, problem };
      } catch {
        /* reservemappen kan heller ikke brukes */
      }
    }
  }
  folderCache = { at: Date.now(), value };
  return value;
}
export function forgetRecordingsFolder() {
  folderCache = null;
}

/** Ledig og total plass der opptakene ligger (null når mappen ikke finnes). */
export function diskSpace(folder = recordingsFolder().folder): { free: number; total: number; used: number } | null {
  try {
    const s = fs.statfsSync(folder);
    const used = all<{ size: number | null }>(`SELECT size FROM dvr_recordings WHERE status = 'done'`).reduce((a, r) => a + (r.size ?? 0), 0);
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize, used };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- rader

export interface RuleRow {
  id: string;
  /** 'series' = fra programoversikten, 'manual' = gjentatt manuelt opptak */
  kind: 'series' | 'manual';
  /** Skjold-kanalen, eller «*» (serie på alle kanaler) */
  channel_id: string;
  title: string;
  new_only: number;
  pre_pad: number;
  post_pad: number;
  keep_count: number | null;
  keep_days: number | null;
  enabled: number;
  created_by: string | null;
  created_at: string;
  quality: string | null;
  time_from: string | null;
  time_to: string | null;
  repeat: string | null;
  start_time: string | null;
  duration_min: number | null;
  weekday: number | null;
  first_date: string | null;
  compress: string | null;
  compress_mb: number | null;
}

/** Serieregel på alle kanaler */
export const ALL_CHANNELS = '*';

export type RecStatus = 'scheduled' | 'recording' | 'done' | 'failed' | 'cancelled';

export interface RecRow {
  id: string;
  rule_id: string | null;
  kind: 'program' | 'series' | 'manual';
  channel_id: string;
  channel_name: string;
  program_id: string | null;
  title: string;
  episode_title: string | null;
  overview: string | null;
  image_url: string | null;
  is_repeat: number;
  start: string;
  end: string;
  pre_pad: number;
  post_pad: number;
  status: RecStatus;
  error: string | null;
  file: string | null;
  parts: string | null;
  size: number | null;
  restarts: number;
  commercial_status: string | null;
  commercial_tool: string | null;
  commercials: string | null;
  jf_item_id: string | null;
  season: number | null;
  episode: number | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  quality: string | null;
  resolution: string | null;
  bandwidth: number | null;
  keep_forever: number;
  compress: string | null;
  compress_mb: number | null;
  compress_status: CompressStatus | null;
  compress_progress: number | null;
  compress_error: string | null;
  compress_encoder: string | null;
  original_size: number | null;
  compressed_at: string | null;
  compress_height: number | null;
}

export type CompressStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

export const recordingById = (id: string) => get<RecRow>('SELECT * FROM dvr_recordings WHERE id = ?', id);
export const ruleById = (id: string) => get<RuleRow>('SELECT * FROM dvr_rules WHERE id = ?', id);
export const rules = () => all<RuleRow>('SELECT * FROM dvr_rules ORDER BY title');
export const recordings = (status?: RecStatus[]) =>
  status?.length
    ? all<RecRow>(`SELECT * FROM dvr_recordings WHERE status IN (${status.map(() => '?').join(',')}) ORDER BY start`, ...status)
    : all<RecRow>('SELECT * FROM dvr_recordings ORDER BY start');

/** Opptaksvinduet med buffer (ms). */
export const recWindow = (r: Pick<RecRow, 'start' | 'end' | 'pre_pad' | 'post_pad'>) => ({
  from: Date.parse(r.start) - r.pre_pad * MIN,
  to: Date.parse(r.end) + r.post_pad * MIN,
});

// ---------------------------------------------------------------- planlegging (rene funksjoner – testet)

export interface GuideProgram {
  id: string;
  title: string;
  episodeTitle: string | null;
  overview: string | null;
  start: string;
  end: string;
  isRepeat: boolean;
  imageUrl: string | null;
  /** Skjold-kanalen (trengs bare for serieregler på alle kanaler) */
  channelId?: string | null;
}

export const normTitle = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\s*\((r|reprise|ny|new)\)\s*$/i, '')
    .replace(/[«»"“”'’:–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Ren: hvilke sendinger en serieregel skal ta opp. Samme tittel (uten store/små bokstaver og tegnsetting), ikke
 * allerede planlagt/tatt opp (samme sending), og med «bare nye»: ikke reprise, og ikke en episode (samme episodetittel)
 * som allerede er tatt opp eller planlagt.
 */
export function planSeries(
  rule: Pick<RuleRow, 'title' | 'new_only'> & Partial<Pick<RuleRow, 'time_from' | 'time_to'>>,
  programs: GuideProgram[],
  existing: Pick<RecRow, 'program_id' | 'start' | 'title' | 'episode_title' | 'status'>[],
  nowMs = Date.now(),
): GuideProgram[] {
  const want = normTitle(rule.title);
  // Også avbrutte: brukeren har valgt bort den sendingen
  const have = new Set(existing.map((r) => r.program_id).filter(Boolean));
  const haveStart = new Set(existing.map((r) => `${normTitle(r.title)}|${r.start}`));
  const seenEpisodes = new Set(
    existing.filter((r) => r.status !== 'failed' && r.status !== 'cancelled' && r.episode_title).map((r) => `${normTitle(r.title)}|${normTitle(r.episode_title!)}`),
  );
  const out: GuideProgram[] = [];
  for (const p of [...programs].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    if (normTitle(p.title) !== want) continue;
    if (Date.parse(p.end) <= nowMs) continue;
    if (!inTimeWindow(p.start, rule.time_from ?? null, rule.time_to ?? null)) continue;
    if (have.has(p.id) || haveStart.has(`${want}|${p.start}`)) continue;
    if (rule.new_only) {
      if (p.isRepeat) continue;
      if (p.episodeTitle) {
        const k = `${want}|${normTitle(p.episodeTitle)}`;
        if (seenEpisodes.has(k)) continue;
        seenEpisodes.add(k);
      }
    }
    out.push(p);
  }
  return out;
}

/** Ren: ferdige opptak som skal slettes etter seriens regel (behold de siste N / slett etter X dager). «Behold for
 *  alltid» (`keep_forever`) teller ikke med og slettes aldri. */
export function retentionVictims(
  rule: Pick<RuleRow, 'keep_count' | 'keep_days'>,
  done: (Pick<RecRow, 'id' | 'start'> & Partial<Pick<RecRow, 'keep_forever'>>)[],
  nowMs = Date.now(),
): string[] {
  const sorted = done.filter((r) => !r.keep_forever).sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  const out = new Set<string>();
  if (rule.keep_count != null && rule.keep_count >= 0) for (const r of sorted.slice(rule.keep_count)) out.add(r.id);
  if (rule.keep_days != null && rule.keep_days > 0) for (const r of sorted) if (nowMs - Date.parse(r.start) > rule.keep_days * 86400_000) out.add(r.id);
  return [...out];
}

// ---------------------------------------------------------------- lokal tid, tidsrom og gjentakelse (rene – testet)

const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** «19:05» → 1145 minutter (null når ugyldig) */
export const hmMinutes = (hm: string | null | undefined): number | null => {
  const m = HM.exec(hm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const isHm = (v: unknown): v is string => typeof v === 'string' && HM.test(v);

/** Lokal dato, ukedag (0 = søndag) og minutter siden midnatt i serverens tidssone (TZ, ellers Oslo). */
export function localParts(ms: number): { date: string; weekday: number; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday ?? '');
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Lokal dato + klokkeslett («2026-12-02», «19:00») → tidspunkt (ms), også over sommertid/vintertid. */
export function zonedTime(date: string, hm: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const min = hmMinutes(hm) ?? 0;
  const wall = Date.UTC(y, mo - 1, d, Math.floor(min / 60), min % 60);
  const offset = (t: number) => {
    const p = localParts(t);
    const [py, pm, pd] = p.date.split('-').map(Number) as [number, number, number];
    return Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - Math.floor(t / 60_000) * 60_000;
  };
  let t = wall - offset(wall);
  t = wall - offset(t);
  return t;
}

const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Starter sendingen i tidsrommet (lokal tid)? Tidsrom over midnatt («22:00»–«02:00») går også. Uten tidsrom: ja. */
export function inTimeWindow(startIso: string, from: string | null, to: string | null): boolean {
  const f = hmMinutes(from);
  const t = hmMinutes(to);
  if (f == null || t == null) return true;
  const m = localParts(Date.parse(startIso)).minutes;
  return f <= t ? m >= f && m <= t : m >= f || m <= t;
}

export type Repeat = 'once' | 'daily' | 'weekdays' | 'weekly';
export const REPEATS: readonly Repeat[] = ['once', 'daily', 'weekdays', 'weekly'];
export const isRepeat = (v: unknown): v is Repeat => typeof v === 'string' && (REPEATS as readonly string[]).includes(v);

/**
 * Ren: når et gjentatt manuelt opptak går mellom `fromMs` og `toMs` – daglig, ukedager (mandag–fredag) eller ukentlig
 * (samme ukedag som første gang), fra og med første dag, på samme lokale klokkeslett også over sommertid.
 */
export function repeatOccurrences(
  rule: Pick<RuleRow, 'repeat' | 'start_time' | 'duration_min' | 'weekday' | 'first_date'>,
  fromMs: number,
  toMs: number,
): { start: string; end: string }[] {
  if (!rule.start_time || !rule.duration_min || !rule.first_date || !isRepeat(rule.repeat) || rule.repeat === 'once') return [];
  const out: { start: string; end: string }[] = [];
  const first = rule.first_date;
  let day = localParts(fromMs - 86400_000).date;
  if (day < first) day = first;
  const last = localParts(toMs).date;
  for (let i = 0; day <= last && i < 400; i++, day = addDays(day, 1)) {
    const start = zonedTime(day, rule.start_time);
    const wd = localParts(start).weekday;
    if (rule.repeat === 'weekdays' && (wd === 0 || wd === 6)) continue;
    if (rule.repeat === 'weekly' && wd !== (rule.weekday ?? localParts(zonedTime(first, rule.start_time)).weekday)) continue;
    const end = start + rule.duration_min * MIN;
    if (end <= fromMs || start >= toMs) continue;
    out.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString() });
  }
  return out;
}

// ---------------------------------------------------------------- konflikter (ren – testet)

export interface Conflict {
  /** Opptaket som ikke får plass (det kommer ikke med fra start) */
  recordingId: string;
  /** Opptakene det kolliderer med */
  withIds: string[];
  from: string;
  to: string;
  limit: number;
}

/**
 * Ren: opptak som ikke får plass når serveren har en grense for samtidige opptak. Det som allerede tar opp, går først,
 * så i rekkefølge etter når opptaket (med buffer) starter. Et opptak er i konflikt når det et sted i vinduet allerede går
 * `limit` andre. `limit` 0 = ingen grense.
 */
export function findConflicts(
  recs: Pick<RecRow, 'id' | 'start' | 'end' | 'pre_pad' | 'post_pad' | 'status' | 'created_at'>[],
  limit: number,
): Conflict[] {
  if (!limit || limit < 1) return [];
  const list = recs
    .filter((r) => r.status === 'scheduled' || r.status === 'recording')
    .map((r) => ({ r, ...recWindow(r) }))
    .sort((a, b) => (a.r.status === 'recording' ? 0 : 1) - (b.r.status === 'recording' ? 0 : 1) || a.from - b.from || a.r.created_at.localeCompare(b.r.created_at));
  const winners: typeof list = [];
  const out: Conflict[] = [];
  for (const x of list) {
    const overlap = winners.filter((w) => w.from < x.to && x.from < w.to);
    // Flest samtidige i vinduet: tell ved hver start (og ved opptakets egen start)
    const points = [x.from, ...overlap.map((w) => w.from).filter((t) => t > x.from && t < x.to)];
    const peak = Math.max(0, ...points.map((t) => overlap.filter((w) => w.from <= t && t < w.to).length));
    if (peak >= limit) {
      out.push({
        recordingId: x.r.id,
        withIds: overlap.map((w) => w.r.id),
        from: new Date(Math.max(x.from, Math.min(...overlap.map((w) => w.from)))).toISOString(),
        to: new Date(Math.min(x.to, Math.max(...overlap.map((w) => w.to)))).toISOString(),
        limit,
      });
    } else winners.push(x);
  }
  return out;
}

// ---------------------------------------------------------------- størrelse og diskplass (rene – testet)

/** Typisk bitrate per kvalitet når kanalens hovedliste ikke er lest ennå (bit/s) */
export const TYPICAL_BPS: Record<RecQuality, number> = { best: 6_000_000, '1080p': 5_000_000, '720p': 3_200_000, '540p': 1_800_000, low: 800_000 };
export const QUALITY_LABEL: Record<RecQuality, string> = { best: 'Beste tilgjengelige', '1080p': '1080p', '720p': '720p', '540p': '540p', low: 'Spar plass' };

/** «1280x720» → «720p» (null når oppløsningen ikke er kjent) */
export const resolutionLabel = (res: string | null | undefined) => {
  const h = variantHeight({ resolution: res ?? null });
  return h ? `${h}p` : null;
};

/** Ren: hvor mange timer det er plass til (rundet ned til hel time under 10, ellers til nærmeste 5). */
export function hoursLeft(freeBytes: number, bytesPerHour: number): number {
  if (!(bytesPerHour > 0) || !(freeBytes > 0)) return 0;
  const h = freeBytes / bytesPerHour;
  return h < 10 ? Math.floor(h * 10) / 10 : h < 100 ? Math.floor(h) : Math.floor(h / 5) * 5;
}

/** Ren: anslått størrelse på et opptak (vinduet med buffer × bytes per time). */
export const estimatedBytes = (r: Pick<RecRow, 'start' | 'end' | 'pre_pad' | 'post_pad'>, bytesPerHour: number) => {
  const { from, to } = recWindow(r);
  return Math.round(((to - from) / 3600_000) * bytesPerHour);
};

/** Varianten som sist ble valgt for kanal + kvalitet (fra hovedlisten). Fylles når kvalitetene vises og ved opptak. */
const measured = new Map<string, { bandwidth: number; resolution: string | null; at: number }>();
export function noteVariant(channelId: string, quality: RecQuality, v: { bandwidth: number; resolution: string | null }) {
  if (v.bandwidth > 0) measured.set(`${channelId}|${quality}`, { bandwidth: v.bandwidth, resolution: v.resolution, at: Date.now() });
}

export const effectiveQuality = (q: string | null | undefined): RecQuality => (isRecQuality(q) ? q : dvrSettings().quality);

/** Anslag for kanal + kvalitet: målt variant (minne, ellers forrige opptak), ellers typisk bitrate. */
export function estimateFor(channelId: string | null, quality: RecQuality): { bytesPerHour: number; bandwidth: number; resolution: string | null; measured: boolean } {
  const m = channelId ? measured.get(`${channelId}|${quality}`) : undefined;
  const prev = !m && channelId
    ? get<{ bandwidth: number; resolution: string | null }>(
        `SELECT bandwidth, resolution FROM dvr_recordings WHERE channel_id = ? AND COALESCE(quality, ?) = ? AND bandwidth IS NOT NULL ORDER BY start DESC LIMIT 1`,
        channelId, dvrSettings().quality, quality,
      )
    : undefined;
  const hit = m ?? prev;
  const bandwidth = hit?.bandwidth || TYPICAL_BPS[quality];
  return { bytesPerHour: bytesPerHourOf(bandwidth), bandwidth, resolution: hit?.resolution ?? null, measured: !!hit };
}

/** Anslaget for diskplassen: snittet av det som er målt for kvaliteten, ellers typisk bitrate. */
export function qualityBytesPerHour(quality: RecQuality): number {
  const seen = [...measured.entries()].filter(([k]) => k.endsWith(`|${quality}`)).map(([, v]) => v.bandwidth);
  const bw = seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : TYPICAL_BPS[quality];
  return bytesPerHourOf(bw);
}

/** Komprimeringen et opptak eller en regel får: overstyringen, ellers standarden i innstillingene. */
export function effectiveCompress(r: { compress?: string | null; compress_mb?: number | null } | null | undefined): {
  mode: CompressMode;
  override: CompressMode | null;
  mbPerHour: number | null;
  bytesPerHour: number | null;
} {
  const s = dvrSettings();
  const override = isCompressMode(r?.compress) ? r!.compress as CompressMode : null;
  const mode = override ?? (isCompressMode(s.compress) ? s.compress : 'off');
  const custom = override === 'custom' ? (r?.compress_mb ?? s.compressMbPerHour) : s.compressMbPerHour;
  const bytesPerHour = targetBytesPerHour(mode, custom);
  return { mode, override, mbPerHour: bytesPerHour ? Math.round(bytesPerHour / 1e6) : null, bytesPerHour };
}

/** Anslaget per time med komprimeringen (aldri mer enn varianten gir). */
export const estimateWithCompress = (bytesPerHour: number, r: { compress?: string | null; compress_mb?: number | null } | null | undefined) =>
  compressedBytesPerHour(bytesPerHour, effectiveCompress(r).bytesPerHour);

/** Ren: et trygt fil-/mappenavn (ingen skråstreker, kontrolltegn eller «..»). */
export function safeName(s: string, max = 80): string {
  const t = s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, max)
    .trim();
  return t || 'Opptak';
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Ren: lokal tid (TZ, ellers Oslo) for filnavnet («2026-12-02 19.00»). */
function zone(): string {
  const tz = process.env.TZ;
  if (tz) {
    try {
      new Intl.DateTimeFormat('nb-NO', { timeZone: tz });
      return tz;
    } catch {
      /* ugyldig TZ (f.eks. «:/etc/localtime») */
    }
  }
  return 'Europe/Oslo';
}
export function osloStamp(iso: string): { date: string; stamp: string; year: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('nb-NO', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, stamp: `${date} ${parts.hour}.${parts.minute}`, year: Number(parts.year) };
}

/**
 * Ren: hvor opptaket lagres. Én mappe per tittel (Jellyfin: serie), filnavn med «S<år>E<nr>» så Jellyfin forstår det
 * som en episode, dato og klokkeslett, og episodetittelen.
 */
export function recordingPath(folder: string, r: Pick<RecRow, 'title' | 'episode_title' | 'start'>, season: number, episode: number): string {
  const show = safeName(r.title);
  const { stamp } = osloStamp(r.start);
  const ep = r.episode_title ? ` - ${safeName(r.episode_title, 60)}` : '';
  return path.join(folder, show, `${show} S${season}E${pad2(episode)} - ${stamp}${ep}.ts`);
}

const xml = (s: string | null | undefined) =>
  String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/** Ren: episode-NFO for Jellyfin (låst, så Jellyfin ikke henter andre metadata over opptaket). */
export function episodeNfo(r: Pick<RecRow, 'title' | 'episode_title' | 'overview' | 'start' | 'channel_name'>, season: number, episode: number): string {
  const { date, stamp } = osloStamp(r.start);
  return `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<episodedetails>
  <title>${xml(r.episode_title || `${r.title} ${stamp}`)}</title>
  <showtitle>${xml(r.title)}</showtitle>
  <plot>${xml(r.overview)}</plot>
  <aired>${date}</aired>
  <premiered>${date}</premiered>
  <season>${season}</season>
  <episode>${episode}</episode>
  <studio>${xml(r.channel_name)}</studio>
  <tag>Opptak</tag>
  <lockdata>true</lockdata>
</episodedetails>
`;
}

export function showNfo(title: string, channel: string): string {
  return `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<tvshow>
  <title>${xml(title)}</title>
  <studio>${xml(channel)}</studio>
  <tag>Opptak</tag>
  <lockdata>true</lockdata>
</tvshow>
`;
}

// ---------------------------------------------------------------- oppretting

export interface NewRecording {
  kind: 'program' | 'series' | 'manual';
  ruleId?: string | null;
  channel: ChannelRow;
  program?: GuideProgram | null;
  title: string;
  start: string;
  end: string;
  prePad: number;
  postPad: number;
  /** null = standardkvaliteten */
  quality?: RecQuality | null;
  /** null = standarden for komprimering */
  compress?: CompressMode | null;
  compressMb?: number | null;
  createdBy?: string | null;
}

export function insertRecording(n: NewRecording): RecRow {
  const id = newId();
  run(
    `INSERT INTO dvr_recordings (id, rule_id, kind, channel_id, channel_name, program_id, title, episode_title, overview, image_url, is_repeat,
      start, "end", pre_pad, post_pad, status, created_by, created_at, quality, compress, compress_mb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?)`,
    id, n.ruleId ?? null, n.kind, n.channel.id, n.channel.name, n.program?.id ?? null, n.title.slice(0, 200), n.program?.episodeTitle ?? null,
    n.program?.overview ?? null, n.program?.imageUrl ?? null, n.program?.isRepeat ? 1 : 0, n.start, n.end, n.prePad, n.postPad, n.createdBy ?? null, nowIso(),
    n.quality ?? null, n.compress ?? null, n.compress === 'custom' ? (n.compressMb ?? null) : null,
  );
  return recordingById(id)!;
}

export interface NewRule {
  kind?: 'series' | 'manual';
  channelId: string;
  title: string;
  newOnly?: boolean;
  prePad: number;
  postPad: number;
  keepCount?: number | null;
  keepDays?: number | null;
  quality?: RecQuality | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  repeat?: Repeat | null;
  startTime?: string | null;
  durationMin?: number | null;
  weekday?: number | null;
  firstDate?: string | null;
  compress?: CompressMode | null;
  compressMb?: number | null;
  createdBy?: string | null;
}

export function insertRule(r: NewRule): RuleRow {
  const id = newId();
  run(
    `INSERT INTO dvr_rules (id, kind, channel_id, title, new_only, pre_pad, post_pad, keep_count, keep_days, enabled, created_by, created_at,
       quality, time_from, time_to, repeat, start_time, duration_min, weekday, first_date, compress, compress_mb)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, r.kind ?? 'series', r.channelId, r.title.slice(0, 200), r.newOnly ? 1 : 0, r.prePad, r.postPad, r.keepCount ?? null, r.keepDays ?? null,
    r.createdBy ?? null, nowIso(), r.quality ?? null, r.timeFrom ?? null, r.timeTo ?? null, r.repeat ?? null, r.startTime ?? null,
    r.durationMin ?? null, r.weekday ?? null, r.firstDate ?? null, r.compress ?? null, r.compress === 'custom' ? (r.compressMb ?? null) : null,
  );
  return ruleById(id)!;
}

/** Hvor langt frem regler planlegges */
export const PLAN_DAYS = 8;

/** Legger inn sendingene serieregelen skal ta opp (fra programoversikten), eller gangene et gjentatt opptak går. */
export function scheduleSeries(rule: RuleRow, programs: GuideProgram[], nowMs = Date.now()): RecRow[] {
  if (!rule.enabled) return [];
  if (rule.kind === 'manual') return scheduleRepeats(rule, nowMs);
  const anyChannel = rule.channel_id === ALL_CHANNELS;
  if (!anyChannel && !channelById(rule.channel_id)) return [];
  const existing = anyChannel ? all<RecRow>('SELECT * FROM dvr_recordings') : all<RecRow>('SELECT * FROM dvr_recordings WHERE channel_id = ?', rule.channel_id);
  const out: RecRow[] = [];
  for (const p of planSeries(rule, programs, existing, nowMs)) {
    const channel = channelById(anyChannel ? (p.channelId ?? '') : rule.channel_id);
    if (!channel) continue;
    out.push(
      insertRecording({
        kind: 'series', ruleId: rule.id, channel, program: p, title: p.title, start: p.start, end: p.end, prePad: rule.pre_pad, postPad: rule.post_pad,
        quality: isRecQuality(rule.quality) ? rule.quality : null, ...ruleCompress(rule), createdBy: rule.created_by,
      }),
    );
  }
  return out;
}

/** Gjentatte manuelle opptak: legger inn gangene de neste dagene (en gang som er avbrutt, kommer ikke tilbake). */
export function scheduleRepeats(rule: RuleRow, nowMs = Date.now()): RecRow[] {
  const channel = channelById(rule.channel_id);
  if (!channel || !rule.enabled) return [];
  const have = new Set(all<{ start: string }>('SELECT start FROM dvr_recordings WHERE rule_id = ?', rule.id).map((r) => r.start));
  return repeatOccurrences(rule, nowMs, nowMs + PLAN_DAYS * 86400_000)
    .filter((o) => !have.has(o.start))
    .map((o) =>
      insertRecording({
        kind: 'manual', ruleId: rule.id, channel, title: rule.title, start: o.start, end: o.end, prePad: rule.pre_pad, postPad: rule.post_pad,
        quality: isRecQuality(rule.quality) ? rule.quality : null, ...ruleCompress(rule), createdBy: rule.created_by,
      }),
    );
}

/** Regelens komprimering videre til opptakene den legger inn */
const ruleCompress = (rule: Pick<RuleRow, 'compress' | 'compress_mb'>) => ({
  compress: isCompressMode(rule.compress) ? rule.compress : null,
  compressMb: rule.compress_mb,
});

// ---------------------------------------------------------------- opptakeren

export type Spawner = (cmd: string, args: string[]) => ChildProcess;
let spawner: Spawner = (cmd, args) => spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
/** Bare for tester: en falsk ffmpeg. */
export function setSpawner(s: Spawner | null) {
  spawner = s ?? ((cmd, args) => spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }));
}

export interface DvrHooks {
  /** Jellyfin skal skanne opptaket (biblioteket «Opptak») */
  scanned: (file: string, r: RecRow) => Promise<void>;
  /** Jellyfin-elementet for filen (null = ikke skannet ennå) */
  findItem: (file: string) => Promise<string | null>;
  /** Lagrer reklamepausene som segmenter for elementet */
  saveSegments: (itemId: string, breaks: Break[]) => void;
  /** Bildet for sendingen (programbildet i Jellyfin), lagres ved siden av filen */
  image: (r: RecRow) => Promise<Buffer | null>;
  /** Reklamedeteksjonen (byttes ut i testene) */
  detect: typeof detectCommercials;
  /** Varianten kvaliteten gir i kanalens hovedliste (null = ukjent; da tar opptakeren det Skjold-adressen gir) */
  probe: (row: ChannelRow, quality: RecQuality) => Promise<ProbedVariant | null>;
  /** Filen er byttet ut (komprimert) på samme sti: Jellyfin skal lese den på nytt */
  replaced: (file: string, r: RecRow) => Promise<void>;
}
export interface ProbedVariant {
  resolution: string | null;
  bandwidth: number;
  /** Egne kilder (ikke via Skjold): medielisten for varianten og et eget lydspor */
  videoUrl?: string | null;
  audioUrl?: string | null;
}
const noHooks: DvrHooks = {
  scanned: async () => undefined,
  findItem: async () => null,
  saveSegments: () => undefined,
  image: async () => null,
  detect: detectCommercials,
  probe: async () => null,
  replaced: async () => undefined,
};
let hooks: DvrHooks = noHooks;
export function setDvrHooks(h: Partial<DvrHooks>) {
  hooks = { ...noHooks, ...hooks, ...h };
}

interface Active {
  child: ChildProcess | null;
  stopping: boolean;
  stderr: string;
  timer: NodeJS.Timeout | null;
}
const active = new Map<string, Active>();
export const isActive = (id: string) => active.has(id);
/** Varianten en kvalitet gir for kanalen (kroken – hovedlisten hos kringkasteren, falsk i testene). */
export const probeQuality = (row: ChannelRow, quality: RecQuality) => hooks.probe(row, quality).catch(() => null);

export interface RecInput {
  url: string;
  userAgent: string | null;
  /** Eget lydspor (egne kilder der lyden ligger for seg) */
  audioUrl?: string | null;
}

/**
 * Adressen ffmpeg tar opp fra: Skjolds egen kanaladresse med kvaliteten (`q`; AES-nøkkelen og medielisten går via
 * Skjold, og Skjold velger varianten), ellers varianten fra kildens hovedliste (når den er lest), ellers kildens adresse.
 */
export function inputFor(row: ChannelRow, quality: RecQuality | null = null, probe: ProbedVariant | null = null): RecInput {
  const ua = row.preset_id ? null : sourceById(row.source_id)?.user_agent ?? null;
  if (viaSkjold(row, !!relayFor(row))) return { url: feedUrl(`ch/${encodeURIComponent(row.id)}.m3u8`) + (quality ? `&q=${quality}` : ''), userAgent: null };
  if (probe?.videoUrl) return { url: probe.videoUrl, audioUrl: probe.audioUrl ?? null, userAgent: ua };
  return { url: row.stream_url ?? '', userAgent: ua };
}

/** Segmentlengden i HLS-delene (sekunder) */
export const SEGMENT_SECONDS = 6;

/**
 * ffmpeg-argumentene for én del av opptaket (ren – testet). Strømmen kopieres (`-c copy`, ingen omkoding) til HLS i
 * delens mappe (`index.m3u8` + `s00000.ts` …), så opptaket kan ses fra start mens det pågår. Segmentene er MPEG-TS og
 * skjøtes til én fil når opptaket er ferdig.
 */
export function ffmpegArgs(input: RecInput, outDir: string, seconds: number): string[] {
  const ua = input.userAgent ? ['-user_agent', input.userAgent] : [];
  return [
    '-nostdin', '-hide_banner', '-loglevel', 'warning', '-y',
    ...ua, '-rw_timeout', '30000000', '-i', input.url,
    ...(input.audioUrl ? [...ua, '-rw_timeout', '30000000', '-i', input.audioUrl] : []),
    // Bilde og alle lydspor. Undertekster tas ikke med: WebVTT fra HLS kan ikke ligge i MPEG-TS, og ffmpeg ville stoppe.
    '-map', '0:v:0?', '-map', input.audioUrl ? '1:a:0?' : '0:a?',
    '-c', 'copy',
    '-t', String(Math.max(1, Math.round(seconds))),
    '-f', 'hls', '-hls_time', String(SEGMENT_SECONDS), '-hls_list_size', '0', '-hls_playlist_type', 'event',
    '-hls_flags', 'temp_file', '-hls_segment_type', 'mpegts',
    '-hls_segment_filename', path.join(outDir, 's%05d.ts'),
    path.join(outDir, 'index.m3u8'),
  ];
}

const parts = (r: RecRow) => JSON.parse(r.parts ?? '[]') as string[];
const tmpDir = (folder: string) => path.join(folder, '.skjold-opptak');
const isSegment = (f: string) => /^s\d{5,}\.ts$/.test(f);

/** Filene i en del i rekkefølge: segmentene i mappen (HLS), eller selve filen (eldre opptak). */
export function partFiles(part: string): string[] {
  try {
    const st = fs.statSync(part);
    if (st.isFile()) return st.size > 0 ? [part] : [];
    return fs
      .readdirSync(part)
      .filter(isSegment)
      .sort()
      .map((f) => path.join(part, f))
      .filter((f) => fs.statSync(f).size > 0);
  } catch {
    return [];
  }
}

const removePart = (part: string) => fs.rmSync(part, { recursive: true, force: true });

/**
 * Ren: spillelisten for et opptak som pågår (eller nettopp er stoppet): alle delene etter hverandre, med
 * #EXT-X-DISCONTINUITY mellom delene. `seg(del, navn)` gir adressen til et segment. Uten #EXT-X-ENDLIST mens det pågår.
 */
export function livePlaylist(partLists: (string | null)[], seg: (part: number, name: string) => string, ended: boolean): string {
  const lines: string[] = [];
  let target = SEGMENT_SECONDS;
  let first = true;
  partLists.forEach((text, i) => {
    if (!text) return;
    const body: string[] = [];
    let dur: number | null = null;
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim();
      if (l.startsWith('#EXTINF:')) dur = Number.parseFloat(l.slice(8)) || SEGMENT_SECONDS;
      else if (l && !l.startsWith('#') && dur != null && isSegment(path.basename(l))) {
        body.push(`#EXTINF:${dur.toFixed(3)},`, seg(i, path.basename(l)));
        target = Math.max(target, Math.ceil(dur));
        dur = null;
      }
    }
    if (!body.length) return;
    if (!first) lines.push('#EXT-X-DISCONTINUITY');
    first = false;
    lines.push(...body);
  });
  return [
    '#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-PLAYLIST-TYPE:EVENT', `#EXT-X-TARGETDURATION:${target}`, '#EXT-X-MEDIA-SEQUENCE:0',
    ...lines, ...(ended ? ['#EXT-X-ENDLIST'] : []), '',
  ].join('\n');
}

/** Spillelistene for delene i et opptak som pågår (null for en del uten liste, f.eks. eldre `.ts`-deler). */
export function partPlaylists(r: RecRow): (string | null)[] {
  return parts(r).map((p) => {
    try {
      return fs.readFileSync(path.join(p, 'index.m3u8'), 'utf8');
    } catch {
      return null;
    }
  });
}

/** Stien til et segment i en del (null når delen eller navnet ikke finnes). */
export function partSegment(r: RecRow, part: number, name: string): string | null {
  const dir = parts(r)[part];
  if (!dir || !isSegment(name)) return null;
  const f = path.join(dir, name);
  return fs.existsSync(f) ? f : null;
}

/** Neste episodenummer i året for tittelen (S<år>E<nr>). */
function nextEpisode(r: RecRow): { season: number; episode: number } {
  const year = osloStamp(r.start).year;
  const n = get<{ n: number }>(
    `SELECT MAX(episode) AS n FROM dvr_recordings WHERE season = ? AND lower(title) = lower(?) AND id != ?`,
    year, r.title, r.id,
  )?.n ?? 0;
  return { season: year, episode: n + 1 };
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((res) => setTimeout(() => res(null), ms).unref?.())]);

/** Starter (eller fortsetter etter en omstart) et opptak. */
export function startRecording(r: RecRow, nowMs = Date.now()): void {
  if (active.has(r.id)) return;
  const row = channelById(r.channel_id);
  const { to } = recWindow(r);
  if (!row) return failRecording(r, 'Kanalen finnes ikke lenger');
  if (!inputFor(row).url) return failRecording(r, 'Kanalen har ingen strømadresse');
  const where = recordingsFolder(true);
  const folder = where.folder;
  const list = parts(r);
  const part = path.join(tmpDir(folder), `${r.id}.${list.length + 1}`);
  try {
    fs.mkdirSync(part, { recursive: true });
  } catch (e: any) {
    return failRecording(r, where.problem ?? explainFolderError(folder, e));
  }
  list.push(part);
  run(
    `UPDATE dvr_recordings SET status = 'recording', parts = ?, started_at = COALESCE(started_at, ?), error = NULL WHERE id = ?`,
    JSON.stringify(list), nowIso(), r.id,
  );
  const a: Active = { child: null, stopping: false, stderr: '', timer: null };
  active.set(r.id, a);
  const t0 = Date.now();
  void (async () => {
    // Varianten for kvaliteten (oppløsning og bitrate vises på opptaket; egne kilder tas opp fra varianten)
    const quality = effectiveQuality(r.quality);
    const probe = await withTimeout(hooks.probe(row, quality).catch(() => null), 8000);
    if (probe) {
      noteVariant(row.id, quality, probe);
      run('UPDATE dvr_recordings SET resolution = ?, bandwidth = ? WHERE id = ?', probe.resolution, Math.round(probe.bandwidth) || null, r.id);
    }
    // Avbrutt mens varianten ble lest?
    if (recordingById(r.id)?.status !== 'recording') {
      active.delete(r.id);
      return finishParts(recordingById(r.id)!, true);
    }
    spawnPart(r.id, a, ffmpegArgs(inputFor(row, quality, probe), part, (to - (nowMs + Date.now() - t0)) / 1000), Math.max(1000, to - (nowMs + Date.now() - t0) + 30_000));
  })();
}

function spawnPart(id: string, a: Active, args: string[], safetyMs: number) {
  const child = spawner(config.ffmpeg, args);
  const r = { id };
  a.child = child;
  child.stderr?.on('data', (d: Buffer) => {
    a.stderr = (a.stderr + d.toString()).slice(-4000);
  });
  child.on('error', (e) => {
    a.stderr += `\n${e.message}`;
  });
  child.on('close', (code) => {
    active.delete(r.id);
    if (a.timer) clearTimeout(a.timer);
    void afterPart(r.id, code, a.stopping, a.stderr);
  });
  // Sikkerhet: stopp ffmpeg litt etter slutten selv om -t ikke slo til
  a.timer = setTimeout(() => stopProcess(r.id), safetyMs);
  a.timer.unref?.();
}

function stopProcess(id: string) {
  const a = active.get(id);
  if (!a?.child) return;
  a.stopping = true;
  a.child.kill('SIGINT'); // ffmpeg avslutter filen pent på SIGINT
  setTimeout(() => {
    if (active.get(id) === a) a.child?.kill('SIGKILL');
  }, 10_000).unref?.();
}

const MAX_RESTARTS = 30;

async function afterPart(id: string, code: number | null, stopped: boolean, stderr: string) {
  const r = recordingById(id);
  if (!r) return;
  if (r.status === 'cancelled') return finishParts(r, true);
  const { to } = recWindow(r);
  const left = to - Date.now();
  // Stoppet ffmpeg før tiden? Start igjen (ny del) – utløpt token, nettfeil eller en skjøt i strømmen
  if (!stopped && left > 15_000 && r.restarts < MAX_RESTARTS) {
    run('UPDATE dvr_recordings SET restarts = restarts + 1, error = ? WHERE id = ?', lastLine(stderr) || `ffmpeg stoppet (${code})`, id);
    const t = setTimeout(() => {
      const again = recordingById(id);
      if (again?.status === 'recording') startRecording(again);
    }, Math.min(10_000, 2000 * (r.restarts + 1)));
    t.unref?.();
    return;
  }
  await finishParts(r, false, stderr);
}

const lastLine = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-1)[0] ?? '';

/** Skjøter delene til én fil, skriver NFO og bilde, ber Jellyfin skanne og starter reklamedeteksjonen. */
async function finishParts(r: RecRow, cancelled: boolean, stderr = '') {
  const list = parts(r).flatMap(partFiles);
  const total = list.reduce((a, p) => a + fs.statSync(p).size, 0);
  if (cancelled && total < 1024 * 1024) {
    for (const p of parts(r)) removePart(p);
    run(`UPDATE dvr_recordings SET parts = NULL, finished_at = ? WHERE id = ?`, nowIso(), r.id);
    return;
  }
  if (total < 256 * 1024) {
    for (const p of parts(r)) removePart(p);
    return failRecording(r, `Fikk ingen bilder fra kanalen${lastLine(stderr) ? `: ${lastLine(stderr)}` : ''}`);
  }
  const folder = recordingsFolder().folder;
  const { season, episode } = nextEpisode(r);
  const file = recordingPath(folder, r, season, episode);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // MPEG-TS kan skjøtes byte for byte (segmentene i hver del, så delene etter hverandre)
    if (list.length === 1) fs.renameSync(list[0]!, file);
    else {
      const fd = fs.openSync(file, 'w');
      try {
        for (const p of list) fs.writeSync(fd, fs.readFileSync(p));
      } finally {
        fs.closeSync(fd);
      }
    }
    for (const p of parts(r)) removePart(p);
    const base = file.replace(/\.ts$/, '');
    fs.writeFileSync(`${base}.nfo`, episodeNfo(r, season, episode));
    const showNfoPath = path.join(path.dirname(file), 'tvshow.nfo');
    if (!fs.existsSync(showNfoPath)) fs.writeFileSync(showNfoPath, showNfo(r.title, r.channel_name));
    const img = await hooks.image(r).catch(() => null);
    if (img?.length) {
      fs.writeFileSync(`${base}-thumb.jpg`, img);
      const poster = path.join(path.dirname(file), 'poster.jpg');
      if (!fs.existsSync(poster)) fs.writeFileSync(poster, img);
    }
  } catch (e: any) {
    return failRecording(r, `Fikk ikke lagret opptaket: ${e?.message ?? e}`);
  }
  const mode = dvrSettings().commercials;
  run(
    `UPDATE dvr_recordings SET status = ?, file = ?, parts = NULL, size = ?, season = ?, episode = ?, finished_at = ?, error = ?,
       commercial_status = ? WHERE id = ?`,
    cancelled ? 'cancelled' : 'done', file, fs.statSync(file).size, season, episode, nowIso(), cancelled ? 'Avbrutt' : null, mode === 'off' ? 'off' : 'pending', r.id,
  );
  const done = recordingById(r.id)!;
  await hooks.scanned(file, done).catch(() => undefined);
  // Reklamedeteksjonen først (på originalen), så komprimeringen
  if (mode !== 'off') queueCommercials(done.id);
  else maybeCompress(done.id);
  if (done.rule_id) applyRetention(done.rule_id);
}

export function failRecording(r: RecRow, message: string) {
  run(`UPDATE dvr_recordings SET status = 'failed', error = ?, finished_at = ? WHERE id = ?`, message.slice(0, 500), nowIso(), r.id);
  recordAlert('error', 'dvr', `Opptaket «${r.title}» (${r.channel_name}) feilet: ${message}`.slice(0, 900), { recordingId: r.id, channel: r.channel_name });
}

/** Avbryter et planlagt eller pågående opptak (det som er tatt opp, beholdes som et avbrutt opptak). */
export function cancelRecording(id: string) {
  const r = recordingById(id);
  if (!r) return;
  if (r.status === 'scheduled') {
    run(`UPDATE dvr_recordings SET status = 'cancelled', finished_at = ? WHERE id = ?`, nowIso(), id);
    return;
  }
  if (r.status === 'recording') {
    run(`UPDATE dvr_recordings SET status = 'cancelled' WHERE id = ?`, id);
    if (active.has(id)) stopProcess(id);
    else void finishParts(recordingById(id)!, true);
  }
}

/** Sletter opptaket (og filen med NFO og bilde). */
export function deleteRecording(id: string) {
  const r = recordingById(id);
  if (!r) return;
  if (r.status === 'recording') cancelRecording(id);
  stopCompress(id);
  if (r.file) {
    fs.rmSync(tempPathFor(r.file), { force: true });
    const base = r.file.replace(/\.ts$/, '');
    for (const f of [r.file, `${base}.nfo`, `${base}-thumb.jpg`]) fs.rmSync(f, { force: true });
    // Tom seriemappe (bare NFO og plakat igjen): bort
    const dir = path.dirname(r.file);
    try {
      const rest = fs.readdirSync(dir).filter((f) => !['tvshow.nfo', 'poster.jpg'].includes(f));
      if (!rest.length) fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* mappen er borte */
    }
    void hooks.scanned(r.file, r).catch(() => undefined);
  }
  for (const p of parts(r)) removePart(p);
  run('DELETE FROM dvr_recordings WHERE id = ?', id);
}

export function applyRetention(ruleId: string, nowMs = Date.now()) {
  const rule = ruleById(ruleId);
  if (!rule) return;
  const done = all<RecRow>(`SELECT * FROM dvr_recordings WHERE rule_id = ? AND status = 'done' AND keep_forever = 0`, ruleId);
  for (const id of retentionVictims(rule, done, nowMs)) deleteRecording(id);
}

// ---------------------------------------------------------------- reklamedeteksjon (én om gangen)

const commercialQueue: string[] = [];
let commercialBusy = false;

export function queueCommercials(id: string) {
  if (!commercialQueue.includes(id)) commercialQueue.push(id);
  void drainCommercials();
}

async function drainCommercials() {
  if (commercialBusy) return;
  commercialBusy = true;
  try {
    while (commercialQueue.length) {
      const id = commercialQueue.shift()!;
      const r = recordingById(id);
      if (!r?.file || !fs.existsSync(r.file)) continue;
      // Ikke mens filen komprimeres (ny deteksjon etterpå leser den komprimerte)
      if (compressBusy === id) {
        setTimeout(() => queueCommercials(id), 30_000).unref?.();
        continue;
      }
      run(`UPDATE dvr_recordings SET commercial_status = 'running' WHERE id = ?`, id);
      try {
        const mode = dvrSettings().commercials;
        const duration = (Date.parse(r.end) - Date.parse(r.start)) / 1000 + (r.pre_pad + r.post_pad) * 60;
        const res = await hooks.detect(r.file, { duration, useComskip: mode !== 'ffmpeg' });
        run(
          `UPDATE dvr_recordings SET commercial_status = 'done', commercial_tool = ?, commercials = ? WHERE id = ?`,
          res.tool, JSON.stringify(res.breaks), id,
        );
        await attachSegments(id);
      } catch (e: any) {
        run(`UPDATE dvr_recordings SET commercial_status = 'failed', error = ? WHERE id = ?`, `Reklamedeteksjonen feilet: ${String(e?.message ?? e)}`.slice(0, 500), id);
      }
      // Komprimeringen venter på reklamedeteksjonen (den skal ha originalen)
      maybeCompress(id);
    }
  } finally {
    commercialBusy = false;
  }
}

/** Finn Jellyfin-elementet for opptaket og lagre reklamepausene som segmenter (prøves igjen til Jellyfin har skannet). */
export async function attachSegments(id: string): Promise<boolean> {
  const r = recordingById(id);
  if (!r?.file) return false;
  const itemId = r.jf_item_id ?? (await hooks.findItem(r.file).catch(() => null));
  if (!itemId) return false;
  if (itemId !== r.jf_item_id) run('UPDATE dvr_recordings SET jf_item_id = ? WHERE id = ?', itemId, id);
  if (r.commercial_status === 'done') hooks.saveSegments(itemId, JSON.parse(r.commercials ?? '[]') as Break[]);
  return true;
}

// ---------------------------------------------------------------- komprimering (én om gangen)

const compressQueue: string[] = [];
let compressBusy: string | null = null;
let compressAbort: AbortController | null = null;
/** Maskinvarekodingen feilet for komprimeringen: hoppes over (6 timer) til innstillingene for maskinvare endres */
let compressHwBroken: { sig: string; until: number; reason: string } | null = null;
const HW_BROKEN_MS = 6 * 3600_000;

const hwSig = () => {
  const s = getSettings();
  return `${s.hwAccel}|${s.vaapiDevice}|${s.hwEncoding}`;
};

/** Koderne komprimeringen prøver nå (maskinvare fra Transkoding-innstillingene, så programvare som reserve). */
export function compressAttempts(codec: CompressCodec = dvrSettings().compressCodec): EncoderAttempt[] {
  const s = getSettings();
  const broken = compressHwBroken && compressHwBroken.sig === hwSig() && compressHwBroken.until > Date.now();
  const hwUsable = s.hwAccel !== 'none' && !hwFallback.active && !missingRenderDevice(s, true) && !broken;
  return encoderAttempts({ codec, hwAccel: s.hwAccel, hwEncoding: s.hwEncoding !== false, hwUsable, encoders: encoderSet() });
}

/** Status for innstillingene og opptakssiden: standardvalget, koderen som brukes og køen. */
export function compressionStatus() {
  const s = dvrSettings();
  const comp = effectiveCompress(null);
  const first = compressAttempts()[0]!;
  const running = compressBusy ? recordingById(compressBusy) : undefined;
  return {
    mode: comp.mode,
    label: COMPRESS_LABEL[comp.mode],
    mbPerHour: comp.mbPerHour,
    bytesPerHour: comp.bytesPerHour,
    customMbPerHour: s.compressMbPerHour,
    customMin: CUSTOM_MB_MIN,
    customMax: CUSTOM_MB_MAX,
    codec: s.compressCodec,
    /** Det som brukes nå: kodek (hevc/h264), koder og maskinvare (null = programvare) */
    codecUsed: first.codec,
    encoder: first.encoder,
    hardware: first.hw,
    /** Maskinvaren feilet nylig (programvare brukes en stund) */
    hardwareProblem: compressHwBroken && compressHwBroken.sig === hwSig() && compressHwBroken.until > Date.now() ? compressHwBroken.reason : null,
    queued: compressQueue.length,
    running: running ? { id: running.id, title: running.title, progress: running.compress_progress ?? 0 } : null,
  };
}

/** Skal opptaket komprimeres automatisk nå (ferdig, valgt, ikke gjort)? Da legges det i køen. */
export function maybeCompress(id: string) {
  const r = recordingById(id);
  if (!r?.file || r.status !== 'done') return;
  if (r.compress_status === 'pending') return queueCompress(id);
  if (r.compress_status) return;
  if (effectiveCompress(r).mode === 'off') return;
  queueCompress(id);
}

/** Legger opptaket i komprimeringskøen (venter på reklamedeteksjonen hvis den ikke er ferdig). */
export function queueCompress(id: string) {
  run(`UPDATE dvr_recordings SET compress_status = 'pending', compress_progress = NULL, compress_error = NULL WHERE id = ? AND COALESCE(compress_status, '') <> 'running'`, id);
  if (compressBusy !== id && !compressQueue.includes(id)) compressQueue.push(id);
  void drainCompress();
}

/** Stopper (eller tar ut av køen) komprimeringen av et opptak. Originalen beholdes. */
export function stopCompress(id: string): boolean {
  const i = compressQueue.indexOf(id);
  if (i >= 0) compressQueue.splice(i, 1);
  const wasRunning = compressBusy === id;
  if (wasRunning) compressAbort?.abort();
  const r = recordingById(id);
  if (r && (r.compress_status === 'pending' || r.compress_status === 'running')) {
    run(`UPDATE dvr_recordings SET compress_status = NULL, compress_progress = NULL WHERE id = ?`, id);
    return true;
  }
  return wasRunning || i >= 0;
}

export const isCompressing = (id: string) => compressBusy === id;

async function drainCompress() {
  if (compressBusy) return;
  while (compressQueue.length) {
    const id = compressQueue.shift()!;
    const r = recordingById(id);
    if (!r?.file || !fs.existsSync(r.file) || (r.compress_status !== 'pending' && r.compress_status !== 'running')) continue;
    // Reklamedeteksjonen skal ha originalen: den legger opptaket i køen igjen når den er ferdig
    if (r.commercial_status === 'pending' || r.commercial_status === 'running') continue;
    compressBusy = id;
    compressAbort = new AbortController();
    try {
      await compressOne(r, compressAbort.signal);
    } catch (e: any) {
      run(`UPDATE dvr_recordings SET compress_status = 'failed', compress_progress = NULL, compress_error = ? WHERE id = ?`, `Komprimeringen feilet: ${String(e?.message ?? e)}`.slice(0, 500), id);
    } finally {
      compressBusy = null;
      compressAbort = null;
    }
  }
}

async function compressOne(r: RecRow, signal: AbortSignal) {
  const target = effectiveCompress(r).bytesPerHour;
  if (!target) {
    run(`UPDATE dvr_recordings SET compress_status = NULL, compress_progress = NULL WHERE id = ?`, r.id);
    return;
  }
  run(`UPDATE dvr_recordings SET compress_status = 'running', compress_progress = 0, compress_error = NULL WHERE id = ?`, r.id);
  const { from, to } = recWindow(r);
  const s = getSettings();
  let lastWrite = 0;
  let lastPct = -1;
  const sig = hwSig();
  const res = await compressFile({
    file: r.file!,
    bytesPerHour: target,
    attempts: compressAttempts(),
    windowSec: Math.max(0, (to - from) / 1000),
    vaapiDevice: s.vaapiDevice,
    threads: s.transcodeThreads,
    signal,
    onProgress: (f) => {
      const pct = Math.floor(f * 100);
      if (pct === lastPct || Date.now() - lastWrite < 1000) return;
      lastPct = pct;
      lastWrite = Date.now();
      run(`UPDATE dvr_recordings SET compress_progress = ? WHERE id = ? AND compress_status = 'running'`, Math.round(f * 1000) / 1000, r.id);
    },
  });
  // Maskinvaren feilet: programvare de neste timene (til maskinvareinnstillingene endres)
  if (res.hwFailed) {
    const kind = parseFfmpegLog('komprimering', res.hwFailed).kind;
    if (kind !== 'source') compressHwBroken = { sig, until: Date.now() + HW_BROKEN_MS, reason: res.hwFailed.slice(0, 300) };
  }
  const now = recordingById(r.id);
  if (!now) return; // slettet underveis
  if (res.ok) {
    run(
      `UPDATE dvr_recordings SET compress_status = 'done', compress_progress = 1, compress_error = NULL, compress_encoder = ?, original_size = COALESCE(original_size, ?),
         size = ?, compressed_at = ?, compress_height = ? WHERE id = ?`,
      res.encoder, res.originalSize, res.size, nowIso(), res.height, r.id,
    );
    const done = recordingById(r.id)!;
    await hooks.replaced(done.file!, done).catch(() => undefined);
    return;
  }
  if (res.cancelled) {
    run(`UPDATE dvr_recordings SET compress_status = NULL, compress_progress = NULL WHERE id = ?`, r.id);
    return;
  }
  if (res.skipped) {
    run(`UPDATE dvr_recordings SET compress_status = 'skipped', compress_progress = NULL, compress_error = ? WHERE id = ?`, res.error, r.id);
    return;
  }
  run(`UPDATE dvr_recordings SET compress_status = 'failed', compress_progress = NULL, compress_error = ? WHERE id = ?`, `Komprimeringen feilet – originalen er beholdt. ${res.error}`.slice(0, 500), r.id);
  recordAlert('warning', 'dvr', `Komprimeringen av «${r.title}» (${r.channel_name}) feilet – originalen er beholdt: ${res.error}`.slice(0, 900), { recordingId: r.id, action: 'compress' });
}

// ---------------------------------------------------------------- takten

export interface TickDeps {
  /** Programoversikten for en kanal (Skjold-id; «*» = alle kanaler, med `channelId` på hvert program) – null når
   *  Jellyfin ikke er klar */
  guide: (channelId: string, from: Date, to: Date) => Promise<GuideProgram[] | null>;
}

/** Feilmeldingen et opptak får mens det venter på ledig plass (grensen for samtidige opptak) */
const WAITING = 'Venter på ledig plass';

let lastExpand = 0;
let ticking = false;

/**
 * Én runde: utvid serieregler (hvert 10. minutt), start opptak som skal i gang, marker de som ble glemt (serveren var
 * nede), fortsett pågående etter en omstart, og koble reklamepauser til Jellyfin-elementet når det er skannet.
 */
export async function tick(deps: TickDeps, nowMs = Date.now(), force = false) {
  if (ticking) return;
  ticking = true;
  try {
    if (force || nowMs - lastExpand > 10 * MIN) {
      lastExpand = nowMs;
      for (const rule of rules().filter((x) => x.enabled)) {
        if (rule.kind === 'manual') {
          scheduleRepeats(rule, nowMs);
          continue;
        }
        const progs = await deps.guide(rule.channel_id, new Date(nowMs), new Date(nowMs + PLAN_DAYS * 86400_000)).catch(() => null);
        // Regelen kan være endret, satt på pause eller slettet mens programoversikten ble hentet
        const fresh = ruleById(rule.id);
        if (progs && fresh?.enabled) scheduleSeries(fresh, progs, nowMs);
      }
    }
    // Grensen for samtidige opptak: det som ikke får plass, venter (og starter når et annet er ferdig)
    const limit = dvrSettings().maxConcurrent;
    let running = recordings(['recording']).length;
    for (const r of recordings(['scheduled', 'recording'])) {
      const { from, to } = recWindow(r);
      if (r.status === 'scheduled') {
        const waited = r.error?.startsWith(WAITING);
        if (to <= nowMs) failRecording(r, waited ? `Ikke tatt opp: grensen er ${limit} opptak samtidig` : 'Serveren var ikke i gang da opptaket skulle gå');
        else if (from <= nowMs + 5000) {
          if (limit > 0 && running >= limit) {
            if (!waited) run('UPDATE dvr_recordings SET error = ? WHERE id = ?', `${WAITING} (grensen er ${limit} opptak samtidig)`, r.id);
            continue;
          }
          running++;
          startRecording(r, nowMs);
        }
      } else if (!active.has(r.id)) {
        // Pågående etter en omstart av serveren: fortsett, eller avslutt med det som ble tatt opp
        if (to - nowMs > 15_000) startRecording(r, nowMs);
        else await finishParts(r, false);
      }
    }
    for (const r of all<RecRow>(`SELECT * FROM dvr_recordings WHERE status = 'done' AND jf_item_id IS NULL AND file IS NOT NULL AND finished_at > ?`, new Date(nowMs - 2 * 86400_000).toISOString())) {
      await attachSegments(r.id);
    }
    // Glemte reklamedeteksjoner (omstart midt i): kjør på nytt
    for (const r of all<RecRow>(`SELECT * FROM dvr_recordings WHERE status = 'done' AND commercial_status IN ('pending', 'running')`)) {
      if (!commercialBusy && !commercialQueue.includes(r.id)) queueCommercials(r.id);
    }
    // Glemte komprimeringer (omstart midt i, eller reklamedeteksjonen var ikke ferdig): i køen igjen
    for (const r of all<RecRow>(
      `SELECT * FROM dvr_recordings WHERE compress_status IN ('pending', 'running') AND file IS NOT NULL AND COALESCE(commercial_status, '') NOT IN ('pending', 'running')`,
    )) {
      if (compressBusy !== r.id && !compressQueue.includes(r.id)) queueCompress(r.id);
    }
    // Serieregler med «slett etter X dager»
    for (const rule of rules().filter((x) => x.keep_days)) applyRetention(rule.id, nowMs);
  } finally {
    ticking = false;
  }
}

export function resetDvrForTests() {
  lastExpand = 0;
  commercialQueue.length = 0;
  compressQueue.length = 0;
  compressHwBroken = null;
}

/** Status for opptakssiden og innstillingene. */
export async function dvrStatus() {
  const s = dvrSettings();
  const where = recordingsFolder(true);
  const disk = diskSpace(where.folder);
  const pending = recordings(['scheduled', 'recording']);
  const rawBph = qualityBytesPerHour(s.quality);
  // Med komprimering: målet per time (aldri mer enn kvaliteten gir)
  const comp = effectiveCompress(null);
  const bph = compressedBytesPerHour(rawBph, comp.bytesPerHour);
  // Plass det planlagte trenger (anslag for hver kanal og kvalitet; det som tar opp nå: resten av vinduet)
  const now = Date.now();
  const scheduledBytes = pending.reduce((sum, r) => {
    const e = estimateWithCompress(estimateFor(r.channel_id, effectiveQuality(r.quality)).bytesPerHour, r);
    const { from, to } = recWindow(r);
    return sum + Math.round((Math.max(0, to - Math.max(from, now)) / 3600_000) * e);
  }, 0);
  return {
    /** Mappen opptakene lagres i nå (reservemappen hvis den valgte ikke kan brukes) */
    folder: where.folder,
    configuredFolder: where.configured,
    folderFallback: where.fallback,
    /** Hvorfor den valgte mappen ikke kan brukes, på norsk (null = i orden) */
    folderProblem: where.problem,
    disk,
    comskip: await hasComskip(),
    commercials: s.commercials,
    prePad: s.prePad,
    postPad: s.postPad,
    quality: s.quality,
    maxConcurrent: s.maxConcurrent,
    /** «Plass til ca. 42 timer i 720p» (med komprimering: i den komprimerte størrelsen) */
    estimate: {
      quality: s.quality, bytesPerHour: bph, hours: disk ? hoursLeft(disk.free, bph) : null,
      compress: comp.mode, uncompressedBytesPerHour: rawBph, uncompressedHours: disk ? hoursLeft(disk.free, rawBph) : null,
    },
    /** Komprimeringen: standardvalget, kodeken og koderen som brukes, og køen */
    compression: compressionStatus(),
    /** Anslått plass de planlagte opptakene trenger, og om det er nok */
    scheduledBytes,
    enoughSpace: disk ? disk.free > scheduledBytes : null,
    conflicts: findConflicts(pending, s.maxConcurrent).length,
    recordingNow: recordings(['recording']).length,
    scheduled: recordings(['scheduled']).length,
    failedRecently: all<{ n: number }>(`SELECT COUNT(*) AS n FROM dvr_recordings WHERE status = 'failed' AND finished_at > ?`, new Date(Date.now() - 7 * 86400_000).toISOString())[0]?.n ?? 0,
  };
}

/** Sletter regel (og planlagte opptak fra den); ferdige opptak beholdes. */
export function deleteRule(id: string) {
  tx(() => {
    run(`DELETE FROM dvr_recordings WHERE rule_id = ? AND status = 'scheduled'`, id);
    run(`UPDATE dvr_recordings SET rule_id = NULL WHERE rule_id = ?`, id);
    run('DELETE FROM dvr_rules WHERE id = ?', id);
  });
}

/** Opptaksmerket på et program: «program» (denne sendingen) eller «series» (en serieregel gjelder tittelen på kanalen). */
export function recordingMarker(): (p: { id: string; title: string }, skjoldChannelId: string | null) => 'program' | 'series' | null {
  const marks = recordingMarks();
  return (p, ch) => marks(p, ch).recording;
}

/**
 * Merkene i guiden: `recording` («program» / «series» – rød prikk) og `recordingNow` (sendingen tas opp akkurat nå –
 * pulserende prikk). Serieregler på alle kanaler («*») gjelder tittelen på hver kanal.
 */
export function recordingMarks(): (p: { id: string; title: string }, skjoldChannelId: string | null) => { recording: 'program' | 'series' | null; recordingNow: boolean } {
  const byProgram = new Map<string, 'program' | 'series'>();
  const live = new Set<string>();
  for (const r of recordings(['scheduled', 'recording'])) {
    if (!r.program_id) continue;
    byProgram.set(r.program_id, r.kind === 'series' ? 'series' : 'program');
    if (r.status === 'recording') live.add(r.program_id);
  }
  const series = new Set(rules().filter((r) => r.enabled && r.kind !== 'manual').map((r) => `${r.channel_id}|${normTitle(r.title)}`));
  return (p, ch) => {
    const t = normTitle(p.title);
    const recording = byProgram.get(p.id) ?? ((ch && series.has(`${ch}|${t}`)) || series.has(`${ALL_CHANNELS}|${t}`) ? 'series' : null);
    return { recording, recordingNow: live.has(p.id) };
  };
}

/** Opptak som feilet siste døgn (rødt merke i sidepanelet). */
export const failedRecordingCount = (sinceMs = 86400_000) =>
  get<{ n: number }>(`SELECT COUNT(*) AS n FROM dvr_recordings WHERE status = 'failed' AND finished_at > ?`, new Date(Date.now() - sinceMs).toISOString())?.n ?? 0;
