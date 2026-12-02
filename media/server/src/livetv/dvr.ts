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
 *  3. «behold de siste N / slett etter X dager» for serien
 *
 * Regler: «program» (én sending), «series» (alle sendinger med samme tittel på kanalen, eventuelt bare nye) og
 * «manual» (kanal, start og slutt). Buffer før og etter (standard 1 og 5 minutter).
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

const MIN = 60_000;

// ---------------------------------------------------------------- innstillinger

export interface DvrSettings {
  /** Opptaksmappen (Jellyfin skanner den som biblioteket «Opptak») */
  folder: string;
  prePad: number;
  postPad: number;
  /** Reklamedeteksjon etter opptaket: comskip (med ffmpeg som reserve), bare ffmpeg, eller av */
  commercials: 'auto' | 'ffmpeg' | 'off';
}
export const DEFAULT_FOLDER = () => process.env.SKJOLD_RECORDINGS_DIR || '/media/opptak';
export function dvrSettings(): DvrSettings {
  return { folder: DEFAULT_FOLDER(), prePad: 1, postPad: 5, commercials: 'auto', ...meta<Partial<DvrSettings>>('dvr', {}) };
}
export function setDvrSettings(patch: Partial<DvrSettings>) {
  setMeta('dvr', { ...dvrSettings(), ...patch });
}

/** Sjekker at mappen kan brukes (lages om den mangler, og må være skrivbar). Kaster en norsk feil. */
export function checkFolder(folder: string): string {
  const abs = path.resolve(folder);
  if (!path.isAbsolute(folder)) throw new Error('Opptaksmappen må være en full sti (f.eks. /media/opptak)');
  fs.mkdirSync(abs, { recursive: true });
  const probe = path.join(abs, `.skjold-skrivetest-${process.pid}`);
  try {
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
  } catch {
    throw new Error(`Skjold får ikke skrive i ${abs}`);
  }
  return abs;
}

/** Ledig og total plass der opptakene ligger (null når mappen ikke finnes). */
export function diskSpace(folder = dvrSettings().folder): { free: number; total: number; used: number } | null {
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
  kind: 'series';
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
}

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
}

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
  rule: Pick<RuleRow, 'title' | 'new_only'>,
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

/** Ren: ferdige opptak som skal slettes etter seriens regel (behold de siste N / slett etter X dager). */
export function retentionVictims(rule: Pick<RuleRow, 'keep_count' | 'keep_days'>, done: Pick<RecRow, 'id' | 'start'>[], nowMs = Date.now()): string[] {
  const sorted = [...done].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  const out = new Set<string>();
  if (rule.keep_count != null && rule.keep_count >= 0) for (const r of sorted.slice(rule.keep_count)) out.add(r.id);
  if (rule.keep_days != null && rule.keep_days > 0) for (const r of sorted) if (nowMs - Date.parse(r.start) > rule.keep_days * 86400_000) out.add(r.id);
  return [...out];
}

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
  createdBy?: string | null;
}

export function insertRecording(n: NewRecording): RecRow {
  const id = newId();
  run(
    `INSERT INTO dvr_recordings (id, rule_id, kind, channel_id, channel_name, program_id, title, episode_title, overview, image_url, is_repeat,
      start, "end", pre_pad, post_pad, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
    id, n.ruleId ?? null, n.kind, n.channel.id, n.channel.name, n.program?.id ?? null, n.title.slice(0, 200), n.program?.episodeTitle ?? null,
    n.program?.overview ?? null, n.program?.imageUrl ?? null, n.program?.isRepeat ? 1 : 0, n.start, n.end, n.prePad, n.postPad, n.createdBy ?? null, nowIso(),
  );
  return recordingById(id)!;
}

export function insertRule(r: { channelId: string; title: string; newOnly: boolean; prePad: number; postPad: number; keepCount: number | null; keepDays: number | null; createdBy?: string | null }): RuleRow {
  const id = newId();
  run(
    `INSERT INTO dvr_rules (id, kind, channel_id, title, new_only, pre_pad, post_pad, keep_count, keep_days, enabled, created_by, created_at)
     VALUES (?, 'series', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    id, r.channelId, r.title.slice(0, 200), r.newOnly ? 1 : 0, r.prePad, r.postPad, r.keepCount, r.keepDays, r.createdBy ?? null, nowIso(),
  );
  return ruleById(id)!;
}

/** Legger inn sendingene serieregelen skal ta opp (fra programoversikten). */
export function scheduleSeries(rule: RuleRow, programs: GuideProgram[], nowMs = Date.now()): RecRow[] {
  const channel = channelById(rule.channel_id);
  if (!channel || !rule.enabled) return [];
  const existing = all<RecRow>('SELECT * FROM dvr_recordings WHERE channel_id = ?', rule.channel_id);
  return planSeries(rule, programs, existing, nowMs).map((p) =>
    insertRecording({ kind: 'series', ruleId: rule.id, channel, program: p, title: p.title, start: p.start, end: p.end, prePad: rule.pre_pad, postPad: rule.post_pad, createdBy: rule.created_by }),
  );
}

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
}
const noHooks: DvrHooks = {
  scanned: async () => undefined,
  findItem: async () => null,
  saveSegments: () => undefined,
  image: async () => null,
  detect: detectCommercials,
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

/** Adressen ffmpeg tar opp fra: Skjolds egen kanaladresse (AES-nøkkelen og medielisten går via Skjold), ellers kildens. */
export function inputFor(row: ChannelRow): { url: string; userAgent: string | null } {
  const ua = row.preset_id ? null : sourceById(row.source_id)?.user_agent ?? null;
  if (viaSkjold(row, !!relayFor(row))) return { url: feedUrl(`ch/${encodeURIComponent(row.id)}.m3u8`), userAgent: null };
  return { url: row.stream_url ?? '', userAgent: ua };
}

/** ffmpeg-argumentene for én del av opptaket (ren – testet). */
export function ffmpegArgs(input: { url: string; userAgent: string | null }, out: string, seconds: number): string[] {
  return [
    '-nostdin', '-hide_banner', '-loglevel', 'warning', '-y',
    ...(input.userAgent ? ['-user_agent', input.userAgent] : []),
    '-rw_timeout', '30000000',
    '-i', input.url,
    // Bilde og alle lydspor. Undertekster tas ikke med: WebVTT fra HLS kan ikke ligge i MPEG-TS, og ffmpeg ville stoppe.
    '-map', '0:v:0?', '-map', '0:a?',
    '-c', 'copy',
    '-t', String(Math.max(1, Math.round(seconds))),
    '-f', 'mpegts', out,
  ];
}

const parts = (r: RecRow) => JSON.parse(r.parts ?? '[]') as string[];
const tmpDir = (folder: string) => path.join(folder, '.skjold-opptak');

/** Neste episodenummer i året for tittelen (S<år>E<nr>). */
function nextEpisode(r: RecRow): { season: number; episode: number } {
  const year = osloStamp(r.start).year;
  const n = get<{ n: number }>(
    `SELECT MAX(episode) AS n FROM dvr_recordings WHERE season = ? AND lower(title) = lower(?) AND id != ?`,
    year, r.title, r.id,
  )?.n ?? 0;
  return { season: year, episode: n + 1 };
}

/** Starter (eller fortsetter etter en omstart) et opptak. */
export function startRecording(r: RecRow, nowMs = Date.now()): void {
  if (active.has(r.id)) return;
  const row = channelById(r.channel_id);
  const { to } = recWindow(r);
  if (!row) return failRecording(r, 'Kanalen finnes ikke lenger');
  const input = inputFor(row);
  if (!input.url) return failRecording(r, 'Kanalen har ingen strømadresse');
  const folder = dvrSettings().folder;
  try {
    fs.mkdirSync(tmpDir(folder), { recursive: true });
  } catch (e: any) {
    return failRecording(r, `Får ikke skrive i opptaksmappen ${folder}: ${e?.message ?? e}`);
  }
  const list = parts(r);
  const part = path.join(tmpDir(folder), `${r.id}.${list.length + 1}.ts`);
  list.push(part);
  run(
    `UPDATE dvr_recordings SET status = 'recording', parts = ?, started_at = COALESCE(started_at, ?), error = NULL WHERE id = ?`,
    JSON.stringify(list), nowIso(), r.id,
  );
  const a: Active = { child: null, stopping: false, stderr: '', timer: null };
  active.set(r.id, a);
  const child = spawner(config.ffmpeg, ffmpegArgs(input, part, (to - nowMs) / 1000));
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
  a.timer = setTimeout(() => stopProcess(r.id), Math.max(1000, to - nowMs + 30_000));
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
  const list = parts(r).filter((p) => fs.existsSync(p) && fs.statSync(p).size > 0);
  const total = list.reduce((a, p) => a + fs.statSync(p).size, 0);
  if (cancelled && total < 1024 * 1024) {
    for (const p of parts(r)) fs.rmSync(p, { force: true });
    run(`UPDATE dvr_recordings SET parts = NULL, finished_at = ? WHERE id = ?`, nowIso(), r.id);
    return;
  }
  if (total < 256 * 1024) {
    for (const p of parts(r)) fs.rmSync(p, { force: true });
    return failRecording(r, `Fikk ingen bilder fra kanalen${lastLine(stderr) ? `: ${lastLine(stderr)}` : ''}`);
  }
  const folder = dvrSettings().folder;
  const { season, episode } = nextEpisode(r);
  const file = recordingPath(folder, r, season, episode);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // MPEG-TS kan skjøtes byte for byte
    if (list.length === 1) fs.renameSync(list[0]!, file);
    else {
      const fd = fs.openSync(file, 'w');
      try {
        for (const p of list) fs.writeSync(fd, fs.readFileSync(p));
      } finally {
        fs.closeSync(fd);
      }
      for (const p of list) fs.rmSync(p, { force: true });
    }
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
  if (mode !== 'off') queueCommercials(done.id);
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
  if (r.file) {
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
  for (const p of parts(r)) fs.rmSync(p, { force: true });
  run('DELETE FROM dvr_recordings WHERE id = ?', id);
}

export function applyRetention(ruleId: string, nowMs = Date.now()) {
  const rule = ruleById(ruleId);
  if (!rule) return;
  const done = all<RecRow>(`SELECT * FROM dvr_recordings WHERE rule_id = ? AND status = 'done'`, ruleId);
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

// ---------------------------------------------------------------- takten

export interface TickDeps {
  /** Programoversikten for en kanal (Skjold-id) – null når Jellyfin ikke er klar */
  guide: (channelId: string, from: Date, to: Date) => Promise<GuideProgram[] | null>;
}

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
        const progs = await deps.guide(rule.channel_id, new Date(nowMs), new Date(nowMs + 8 * 86400_000)).catch(() => null);
        if (progs) scheduleSeries(rule, progs, nowMs);
      }
    }
    for (const r of recordings(['scheduled', 'recording'])) {
      const { from, to } = recWindow(r);
      if (r.status === 'scheduled') {
        if (to <= nowMs) failRecording(r, 'Serveren var ikke i gang da opptaket skulle gå');
        else if (from <= nowMs + 5000) startRecording(r, nowMs);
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
    // Serieregler med «slett etter X dager»
    for (const rule of rules().filter((x) => x.keep_days)) applyRetention(rule.id, nowMs);
  } finally {
    ticking = false;
  }
}

export function resetDvrForTests() {
  lastExpand = 0;
  commercialQueue.length = 0;
}

/** Status for opptakssiden og innstillingene. */
export async function dvrStatus() {
  const s = dvrSettings();
  return {
    folder: s.folder,
    disk: diskSpace(s.folder),
    comskip: await hasComskip(),
    commercials: s.commercials,
    prePad: s.prePad,
    postPad: s.postPad,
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
  const byProgram = new Map<string, 'program' | 'series'>();
  for (const r of recordings(['scheduled', 'recording'])) if (r.program_id) byProgram.set(r.program_id, r.kind === 'series' ? 'series' : 'program');
  const series = new Set(rules().filter((r) => r.enabled).map((r) => `${r.channel_id}|${normTitle(r.title)}`));
  return (p, ch) => byProgram.get(p.id) ?? (ch && series.has(`${ch}|${normTitle(p.title)}`) ? 'series' : null);
}

/** Opptak som feilet siste døgn (rødt merke i sidepanelet). */
export const failedRecordingCount = (sinceMs = 86400_000) =>
  get<{ n: number }>(`SELECT COUNT(*) AS n FROM dvr_recordings WHERE status = 'failed' AND finished_at > ?`, new Date(Date.now() - sinceMs).toISOString())?.n ?? 0;
