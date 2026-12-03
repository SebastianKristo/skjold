/**
 * Opptak (DVR) for Direkte-TV – API i docs/API.md § Opptak, oversikt i docs/DIREKTE-TV.md § Opptak.
 *
 *  - /api/livetv/recordings…          opptaksmaskinen: planlagte, pågående og ferdige opptak, serieregler og gjentatte
 *                                     opptak, kvalitet, konflikter og diskanslag (alle unntatt barneprofiler)
 *  - /api/livetv/rec/<id>/…           et opptak som pågår, som HLS («Se fra start»; signerte, tidsbegrensede adresser)
 *  - /api/livetv/recordings/<id>/compress  «Komprimer nå» (POST) og stopp (DELETE)
 *  - /api/admin/livetv/dvr            opptaksmappe, buffer, standardkvalitet, grense, reklamedeteksjon og komprimering (admin)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { HttpError, badRequest, forbidden, notFound } from '../util/misc.js';
import {
  ALL_CHANNELS, PLAN_DAYS, QUALITY_LABEL, cancelRecording, checkFolder, deleteRecording, forgetRecordingsFolder, deleteRule, dvrSettings, dvrStatus, effectiveQuality, estimateFor,
  estimatedBytes, findConflicts, probeQuality, insertRecording, insertRule, isHm, isRepeat, livePlaylist, localParts, noteVariant, normTitle, partPlaylists, partSegment,
  queueCommercials, recWindow, recordingById, recordings, resolutionLabel, ruleById, rules, scheduleRepeats, scheduleSeries, setDvrSettings, tick,
  effectiveCompress, estimateWithCompress, isCompressing, queueCompress, stopCompress,
  type Conflict, type GuideProgram, type RecRow, type RuleRow,
} from '../livetv/dvr.js';
import {
  CODEC_LABEL, COMPRESS_CODECS, COMPRESS_LABEL, COMPRESS_MODES, COMPRESS_MB_PER_HOUR, CUSTOM_MB_MAX, CUSTOM_MB_MIN, isCompressCodec, isCompressMode, targetBytesPerHour,
  type CompressMode,
} from '../livetv/compress.js';
import { ensureRecordingsLibrary, guideFor, installDvrHooks, seriesLibraryFolders } from '../livetv/dvrJellyfin.js';
import { REC_QUALITIES, bytesPerHourOf, isRecQuality, type RecQuality } from '../livetv/m3u.js';
import { channelById } from '../livetv/store.js';
import { channelsFor, liveReady, programById } from '../livetv/jellyfin.js';
import { logoBackgroundOf, logoUrlOf } from '../livetv/logos.js';
import { derivedSecret } from '../livetv/stream.js';
import { run } from '../db.js';
import { forgetComskip } from '../livetv/commercials.js';

const MAX_PAD = 120;
const MAX_CONCURRENT = 8;

function canRecord(req: FastifyRequest) {
  if (!req.user) throw new HttpError(401, 'Ikke innlogget');
  if (req.user.isKid) throw forbidden('Barneprofiler kan ikke ta opp');
}
function canChange(req: FastifyRequest, createdBy: string | null) {
  if (req.user?.isAdmin || (createdBy && createdBy === req.user?.id)) return;
  throw forbidden('Bare den som laget opptaket, eller en administrator, kan endre det');
}

export function validPad(v: unknown, fallback: number, field: string): number {
  if (v == null || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n) || n < 0 || n > MAX_PAD) throw badRequest(`${field} må være et helt antall minutter fra 0 til ${MAX_PAD}`);
  return n;
}
export function validKeep(v: unknown, field: string, max: number): number | null {
  if (v == null || v === '' || v === 0) return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) throw badRequest(`${field} må være et heltall fra 1 til ${max}`);
  return n;
}
/** Kvalitet: utelatt = `fallback`, null/«default» = standardkvaliteten, ellers en av REC_QUALITIES */
export function validQuality(v: unknown, fallback: RecQuality | null = null): RecQuality | null {
  if (v === undefined) return fallback;
  if (v === null || v === '' || v === 'default') return null;
  if (!isRecQuality(v)) throw badRequest(`Kvalitet må være en av ${REC_QUALITIES.join(', ')}`);
  return v;
}
/** Komprimering: utelatt = `fallback`, null/«default» = standarden, ellers off/small/medium/custom */
export function validCompress(v: unknown, fallback: CompressMode | null = null): CompressMode | null {
  if (v === undefined) return fallback;
  if (v === null || v === '' || v === 'default') return null;
  if (!isCompressMode(v)) throw badRequest(`Komprimering må være en av ${COMPRESS_MODES.join(', ')}`);
  return v;
}
/** «Egendefinert»: MB per time (utelatt = `fallback`) */
export function validCompressMb(v: unknown, fallback: number | null = null): number | null {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n) || n < CUSTOM_MB_MIN || n > CUSTOM_MB_MAX) throw badRequest(`Størrelsen må være et helt antall MB per time fra ${CUSTOM_MB_MIN} til ${CUSTOM_MB_MAX}`);
  return n;
}

/** Komprimeringen for svarene (opptak og regler) */
function compressView(r: { compress?: string | null; compress_mb?: number | null }) {
  const c = effectiveCompress(r);
  return { compress: c.mode, compressLabel: COMPRESS_LABEL[c.mode], compressOverride: c.override, compressMbPerHour: c.mbPerHour, compressBytesPerHour: c.bytesPerHour };
}

/** Tidsrom for en serie («18:00»–«23:59»): begge eller ingen */
function validWindow(from: unknown, to: unknown): { from: string | null; to: string | null } {
  const empty = (v: unknown) => v == null || v === '';
  if (empty(from) && empty(to)) return { from: null, to: null };
  if (!isHm(from) || !isHm(to)) throw badRequest('Tidsrommet må ha start og slutt som TT:MM (f.eks. 18:00 og 23:59)');
  return { from, to };
}

const iso = (v: unknown, field: string) => {
  const t = typeof v === 'number' ? v : Date.parse(String(v ?? ''));
  if (!Number.isFinite(t)) throw badRequest(`${field} mangler eller er ugyldig (bruk ISO-8601)`);
  return new Date(t).toISOString();
};

interface ViewCtx {
  conflicts: Map<string, Conflict>;
  titles: Map<string, string>;
  rules: Map<string, RuleRow>;
}

function viewCtx(list: RecRow[] = recordings()): ViewCtx {
  return {
    conflicts: new Map(findConflicts(list, dvrSettings().maxConcurrent).map((c) => [c.recordingId, c])),
    titles: new Map(list.map((r) => [r.id, r.title])),
    rules: new Map(rules().map((r) => [r.id, r])),
  };
}

function recordingView(r: RecRow, ctx: ViewCtx = viewCtx()) {
  const { from, to } = recWindow(r);
  const quality = effectiveQuality(r.quality);
  const hours = (to - from) / 3600_000;
  const est = estimateFor(r.channel_id, quality);
  const done = r.status === 'done' || r.status === 'cancelled';
  // Ferdige: målt størrelse; ellers anslaget for kanalen og kvaliteten (med komprimering: målet, aldri mer enn varianten)
  const bph = done && r.size && hours > 0 ? Math.round(r.size / hours) : estimateWithCompress(r.bandwidth ? bytesPerHourOf(r.bandwidth) : est.bytesPerHour, r);
  const comp = compressView(r);
  const conflict = ctx.conflicts.get(r.id);
  const rule = r.rule_id ? ctx.rules.get(r.rule_id) : undefined;
  return {
    id: r.id,
    ruleId: r.rule_id,
    kind: r.kind,
    channelId: r.channel_id,
    channelName: r.channel_name,
    logoUrl: logoUrlOf(r.channel_id),
    logoBackground: logoBackgroundOf(r.channel_id),
    color: null as string | null,
    programId: r.program_id,
    title: r.title,
    episodeTitle: r.episode_title,
    overview: r.overview,
    imageUrl: r.image_url,
    isRepeat: !!r.is_repeat,
    start: r.start,
    end: r.end,
    prePad: r.pre_pad,
    postPad: r.post_pad,
    recordFrom: new Date(from).toISOString(),
    recordTo: new Date(to).toISOString(),
    durationSeconds: Math.round((to - from) / 1000),
    status: r.status,
    error: r.error,
    /** Venter på ledig plass (grensen for samtidige opptak) */
    waiting: r.status === 'scheduled' && !!r.error?.startsWith('Venter'),
    fileName: r.file ? r.file.split('/').pop() : null,
    size: r.size,
    restarts: r.restarts,
    /** Kvaliteten opptaket tas opp i (`qualityOverride` null = standardkvaliteten fra innstillingene) */
    quality,
    qualityLabel: QUALITY_LABEL[quality],
    qualityOverride: isRecQuality(r.quality) ? r.quality : null,
    /** Varianten som ble tatt opp («1280x720», bit/s) og merket («720p») */
    resolution: r.resolution,
    resolutionLabel: resolutionLabel(r.resolution),
    bandwidth: r.bandwidth,
    estimatedBytesPerHour: bph,
    estimatedBytes: done && r.size != null ? r.size : estimatedBytes(r, bph),
    keepForever: !!r.keep_forever,
    ...comp,
    /** Komprimeringen: status («Komprimerer … 42 %»), størrelsen før og etter, og koderen som ble brukt */
    compression: {
      status: r.compress_status,
      progress: r.compress_status === 'running' ? (r.compress_progress ?? 0) : null,
      running: isCompressing(r.id),
      error: r.compress_error,
      originalSize: r.original_size,
      size: r.compress_status === 'done' ? r.size : null,
      encoder: r.compress_encoder,
      codec: r.compress_encoder ? (/hevc|265/.test(r.compress_encoder) ? 'hevc' : 'h264') : null,
      hardware: !!r.compress_encoder && !r.compress_encoder.startsWith('lib'),
      height: r.compress_height,
      /** Ventet størrelse med valget (vinduet × målet per time) */
      targetBytes: comp.compressBytesPerHour ? Math.round(hours * comp.compressBytesPerHour) : null,
      at: r.compressed_at,
    },
    repeat: rule?.kind === 'manual' && isRepeat(rule.repeat) ? rule.repeat : 'once',
    conflict: conflict
      ? { withIds: conflict.withIds, withTitles: conflict.withIds.map((id) => ctx.titles.get(id) ?? ''), from: conflict.from, to: conflict.to, limit: conflict.limit }
      : null,
    commercials: {
      status: r.commercial_status,
      tool: r.commercial_tool,
      count: r.commercials ? (JSON.parse(r.commercials) as unknown[]).length : 0,
      breaks: r.commercials ? (JSON.parse(r.commercials) as { start: number; end: number }[]) : [],
    },
    itemId: r.jf_item_id,
    createdBy: r.created_by,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  };
}

function ruleView(r: RuleRow, all: RecRow[] = recordings()) {
  const anyChannel = r.channel_id === ALL_CHANNELS;
  const ch = anyChannel ? null : channelById(r.channel_id);
  const recs = all.filter((x) => x.rule_id === r.id);
  const quality = effectiveQuality(r.quality);
  const next = recs.filter((x) => x.status === 'scheduled' || x.status === 'recording').sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  return {
    id: r.id,
    /** «series» = fra programoversikten, «manual» = gjentatt manuelt opptak */
    kind: r.kind,
    channelId: r.channel_id,
    allChannels: anyChannel,
    channelName: anyChannel ? 'Alle kanaler' : (ch?.name ?? null),
    logoUrl: anyChannel ? null : logoUrlOf(r.channel_id),
    logoBackground: anyChannel ? null : logoBackgroundOf(r.channel_id),
    title: r.title,
    newOnly: !!r.new_only,
    prePad: r.pre_pad,
    postPad: r.post_pad,
    keepCount: r.keep_count,
    keepDays: r.keep_days,
    enabled: !!r.enabled,
    paused: !r.enabled,
    quality,
    qualityLabel: QUALITY_LABEL[quality],
    qualityOverride: isRecQuality(r.quality) ? r.quality : null,
    timeFrom: r.time_from,
    timeTo: r.time_to,
    repeat: r.kind === 'manual' && isRepeat(r.repeat) ? r.repeat : null,
    startTime: r.start_time,
    durationMinutes: r.duration_min,
    weekday: r.weekday,
    firstDate: r.first_date,
    ...compressView(r),
    estimatedBytesPerHour: estimateWithCompress(estimateFor(anyChannel ? null : r.channel_id, quality).bytesPerHour, r),
    upcoming: recs.filter((x) => x.status === 'scheduled').length,
    recorded: recs.filter((x) => x.status === 'done').length,
    nextStart: next?.start ?? null,
    createdBy: r.created_by,
  };
}

async function overview() {
  const all = recordings();
  const ctx = viewCtx(all);
  const conflicts = findConflicts(all, dvrSettings().maxConcurrent);
  return {
    status: await dvrStatus(),
    recordings: all.filter((r) => r.status !== 'cancelled' || r.file).map((r) => recordingView(r, ctx)),
    rules: rules().map((r) => ruleView(r, all)),
    conflicts: conflicts.map((c) => ({ ...c, title: ctx.titles.get(c.recordingId) ?? '', withTitles: c.withIds.map((id) => ctx.titles.get(id) ?? '') })),
  };
}

/** Skjold-kanalen bak en Jellyfin-kanal (eller Skjold-id-en direkte). */
async function skjoldChannel(req: FastifyRequest, id: string) {
  const direct = channelById(id);
  if (direct) return direct;
  const ch = (await channelsFor(req)).find((c) => c.id === id);
  const row = ch?.skjoldId ? channelById(ch.skjoldId) : undefined;
  if (!row) throw notFound('Kanalen finnes ikke');
  return row;
}

// ---- «Se fra start»: signerte adresser til spillelisten og segmentene for et opptak som pågår
const LIVE_TTL_S = 12 * 3600;
const liveSig = (id: string, exp: number) => crypto.createHmac('sha256', derivedSecret('skjold-dvr-live')).update(`${id}\n${exp}`).digest('base64url').slice(0, 32);
function liveQuery(id: string, nowMs = Date.now()) {
  const exp = Math.floor(nowMs / 1000) + LIVE_TTL_S;
  return `x=${exp}&s=${liveSig(id, exp)}`;
}
function liveOk(id: string, x: unknown, s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d+$/.test(String(x ?? ''))) return false;
  const exp = Number(x);
  if (exp * 1000 < Date.now()) return false;
  const want = Buffer.from(liveSig(id, exp));
  const got = Buffer.from(s);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

let timer: NodeJS.Timeout | null = null;

export default async function recordingRoutes(app: FastifyInstance) {
  installDvrHooks();
  const deps = { guide: guideFor };
  timer = setInterval(() => void tick(deps).catch(() => undefined), 20_000);
  timer.unref();
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
  });

  app.get('/api/livetv/recordings', async (req) => {
    canRecord(req);
    return overview();
  });

  /**
   * Kvalitetene for en kanal: varianten hver kvalitet gir (oppløsning og bitrate fra kanalens hovedliste) og anslått
   * størrelse per time. Uten kanal, eller når hovedlisten ikke kan leses: typiske verdier (`measured: false`).
   */
  app.get<{ Querystring: { channelId?: string } }>('/api/livetv/recordings/qualities', async (req) => {
    canRecord(req);
    const id = req.query.channelId;
    const row = id && id !== ALL_CHANNELS ? await skjoldChannel(req, id).catch(() => null) : null;
    const qualities = [];
    for (const q of REC_QUALITIES) {
      if (row) {
        const v = await probeQuality(row, q);
        if (v) noteVariant(row.id, q, v);
      }
      const e = estimateFor(row?.id ?? null, q);
      qualities.push({ id: q, label: QUALITY_LABEL[q], resolution: e.resolution, resolutionLabel: resolutionLabel(e.resolution), bandwidth: e.bandwidth, estimatedBytesPerHour: e.bytesPerHour, measured: e.measured });
    }
    const s = dvrSettings();
    const def = effectiveCompress(null);
    return {
      channelId: row?.id ?? null,
      default: s.quality,
      qualities,
      /** Komprimeringen: standardvalget og hva hvert valg gir per time (anslaget er det minste av varianten og målet) */
      compress: {
        default: def.mode,
        codec: s.compressCodec,
        codecLabel: CODEC_LABEL[s.compressCodec],
        options: COMPRESS_MODES.map((m) => ({
          id: m,
          label: COMPRESS_LABEL[m],
          bytesPerHour: targetBytesPerHour(m, s.compressMbPerHour),
          mbPerHour: m === 'custom' ? s.compressMbPerHour : m === 'off' ? null : COMPRESS_MB_PER_HOUR[m],
        })),
        customMin: CUSTOM_MB_MIN,
        customMax: CUSTOM_MB_MAX,
      },
    };
  });

  /**
   * Nytt opptak (docs/API.md § Opptak):
   *  - `{ programId, quality?, prePad?, postPad? }` – sendingen
   *  - `{ programId, series: true, … }` eller `{ series: true, title, channelId | "*", … }` – serieregel (`newOnly`,
   *    `keepCount`, `keepDays`, `timeFrom`/`timeTo`, `quality`)
   *  - `{ channelId, start, end, title?, repeat?, quality? }` – manuelt opptak, én gang eller gjentatt
   */
  app.post<{ Body: Record<string, unknown> }>('/api/livetv/recordings', async (req) => {
    canRecord(req);
    if (!liveReady() && (req.body?.programId || req.body?.series)) throw new HttpError(409, 'Direkte-TV krever Jellyfin som medie-motor');
    const b = req.body ?? {};
    const s = dvrSettings();
    const prePad = validPad(b.prePad, s.prePad, 'Buffer før');
    const postPad = validPad(b.postPad, s.postPad, 'Buffer etter');
    const quality = validQuality(b.quality);
    const compress = validCompress(b.compress);
    // «Egendefinert» uten tall: størrelsen fra innstillingene
    const compressMb = validCompressMb(b.compressMbPerHour);

    // Serieregel: fra et program, eller fra søket (tittel + kanal eller alle kanaler)
    if (b.series === true) {
      let prog: GuideProgram | null = null;
      let channelId: string;
      let channelName: string;
      let title: string;
      if (typeof b.programId === 'string' && b.programId) {
        const p = await programById(req.user.id, b.programId);
        if (p.placeholder) throw badRequest('Kanalen har ingen programoversikt – bruk manuelt opptak');
        const row = await skjoldChannel(req, p.channelId);
        prog = { id: p.id, title: p.title, episodeTitle: p.episodeTitle, overview: p.overview, start: p.start, end: p.end, isRepeat: p.isRepeat, imageUrl: p.imageUrl, channelId: row.id };
        title = p.title;
        channelId = b.allChannels === true || b.channelId === ALL_CHANNELS ? ALL_CHANNELS : row.id;
        channelName = channelId === ALL_CHANNELS ? 'alle kanaler' : row.name;
      } else {
        title = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : '';
        if (!title) throw badRequest('Skriv tittelen på serien');
        if (b.channelId === ALL_CHANNELS || b.channelId == null || b.channelId === '') {
          channelId = ALL_CHANNELS;
          channelName = 'alle kanaler';
        } else {
          const row = await skjoldChannel(req, String(b.channelId));
          channelId = row.id;
          channelName = row.name;
        }
      }
      const existing = rules().find((r) => r.kind !== 'manual' && r.channel_id === channelId && normTitle(r.title) === normTitle(title));
      if (existing) throw new HttpError(409, `«${title}» tas allerede opp som serie på ${channelName}`);
      const win = validWindow(b.timeFrom, b.timeTo);
      const rule = insertRule({
        channelId, title, newOnly: b.newOnly === true, prePad, postPad, quality, compress, compressMb,
        keepCount: validKeep(b.keepCount, 'Behold de siste', 999), keepDays: validKeep(b.keepDays, 'Slett etter', 3650),
        timeFrom: win.from, timeTo: win.to, createdBy: req.user.id,
      });
      const progs = (await guideFor(channelId, new Date(), new Date(Date.now() + PLAN_DAYS * 86400_000)).catch(() => null)) ?? (prog ? [prog] : []);
      if (prog && !progs.some((x) => x.id === prog.id)) progs.push(prog);
      scheduleSeries(rule, progs);
      void tick(deps).catch(() => undefined);
      return { rule: ruleView(ruleById(rule.id)!), overview: await overview() };
    }

    if (typeof b.programId === 'string' && b.programId) {
      const p = await programById(req.user.id, b.programId);
      if (p.placeholder) throw badRequest('Kanalen har ingen programoversikt – bruk manuelt opptak');
      if (Date.parse(p.end) <= Date.now()) throw badRequest('Programmet er allerede ferdig');
      const row = await skjoldChannel(req, p.channelId);
      const prog: GuideProgram = { id: p.id, title: p.title, episodeTitle: p.episodeTitle, overview: p.overview, start: p.start, end: p.end, isRepeat: p.isRepeat, imageUrl: p.imageUrl };
      if (recordings(['scheduled', 'recording']).some((r) => r.program_id === p.id)) throw new HttpError(409, 'Programmet tas allerede opp');
      const rec = insertRecording({ kind: 'program', channel: row, program: prog, title: p.title, start: p.start, end: p.end, prePad, postPad, quality, compress, compressMb, createdBy: req.user.id });
      void tick(deps).catch(() => undefined);
      return { recording: recordingView(rec), overview: await overview() };
    }

    if (typeof b.channelId === 'string' && b.channelId) {
      const row = await skjoldChannel(req, b.channelId);
      const start = iso(b.start, 'Start');
      const end = iso(b.end, 'Slutt');
      if (Date.parse(end) <= Date.parse(start)) throw badRequest('Slutt må være etter start');
      if (Date.parse(end) - Date.parse(start) > 12 * 3600_000) throw badRequest('Et opptak kan vare høyst 12 timer');
      const repeat = b.repeat == null || b.repeat === '' ? 'once' : b.repeat;
      if (!isRepeat(repeat)) throw badRequest('Gjentakelse må være once, daily, weekdays eller weekly');
      const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 120) : `${row.name} – manuelt opptak`;
      const manualPre = validPad(b.prePad, 0, 'Buffer før');
      const manualPost = validPad(b.postPad, 0, 'Buffer etter');
      if (repeat !== 'once') {
        // Gjentatt: en regel med lokal starttid og varighet; gangene legges inn 8 dager frem (også de som allerede er passert i dag hoppes over)
        const lp = localParts(Date.parse(start));
        const rule = insertRule({
          kind: 'manual', channelId: row.id, title, prePad: manualPre, postPad: manualPost, quality, compress, compressMb, repeat,
          startTime: `${String(Math.floor(lp.minutes / 60)).padStart(2, '0')}:${String(lp.minutes % 60).padStart(2, '0')}`,
          durationMin: Math.round((Date.parse(end) - Date.parse(start)) / 60_000), weekday: lp.weekday, firstDate: lp.date, createdBy: req.user.id,
        });
        scheduleRepeats(rule);
        void tick(deps).catch(() => undefined);
        return { rule: ruleView(ruleById(rule.id)!), overview: await overview() };
      }
      if (Date.parse(end) <= Date.now()) throw badRequest('Slutt er allerede passert');
      const rec = insertRecording({ kind: 'manual', channel: row, title, start, end, prePad: manualPre, postPad: manualPost, quality, compress, compressMb, createdBy: req.user.id });
      void tick(deps).catch(() => undefined);
      return { recording: recordingView(rec), overview: await overview() };
    }
    throw badRequest('Velg et program (programId), en serie (series + title) eller kanal, start og slutt');
  });

  /** Endre ett opptak: kvalitet og buffer (planlagt), komprimering (til det er ferdig), «behold for alltid» (ferdig). */
  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/livetv/recordings/:id', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    const b = req.body ?? {};
    if (b.quality !== undefined || b.prePad !== undefined || b.postPad !== undefined) {
      if (r.status !== 'scheduled') throw badRequest('Kvalitet og buffer kan bare endres før opptaket starter');
      run(
        'UPDATE dvr_recordings SET quality = ?, pre_pad = ?, post_pad = ? WHERE id = ?',
        validQuality(b.quality, isRecQuality(r.quality) ? r.quality : null), validPad(b.prePad, r.pre_pad, 'Buffer før'), validPad(b.postPad, r.post_pad, 'Buffer etter'), r.id,
      );
    }
    if (b.compress !== undefined || b.compressMbPerHour !== undefined) {
      if (r.status !== 'scheduled' && r.status !== 'recording') throw badRequest('Komprimeringen kan bare endres før opptaket er ferdig – bruk «Komprimer nå»');
      const mode = validCompress(b.compress, isCompressMode(r.compress) ? r.compress : null);
      run('UPDATE dvr_recordings SET compress = ?, compress_mb = ? WHERE id = ?', mode, mode === 'custom' ? validCompressMb(b.compressMbPerHour, r.compress_mb) : null, r.id);
    }
    if (b.keepForever !== undefined) run('UPDATE dvr_recordings SET keep_forever = ? WHERE id = ?', b.keepForever ? 1 : 0, r.id);
    return overview();
  });

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/livetv/recordings/rules/:id', async (req) => {
    canRecord(req);
    const r = ruleById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    const b = req.body ?? {};
    const win = b.timeFrom === undefined && b.timeTo === undefined ? { from: r.time_from, to: r.time_to } : validWindow(b.timeFrom, b.timeTo);
    const compress = validCompress(b.compress, isCompressMode(r.compress) ? r.compress : null);
    const compressMb = compress === 'custom' ? validCompressMb(b.compressMbPerHour, r.compress_mb) : null;
    run(
      `UPDATE dvr_rules SET new_only = ?, pre_pad = ?, post_pad = ?, keep_count = ?, keep_days = ?, enabled = ?, quality = ?, time_from = ?, time_to = ?, compress = ?, compress_mb = ? WHERE id = ?`,
      b.newOnly === undefined ? r.new_only : b.newOnly ? 1 : 0,
      validPad(b.prePad, r.pre_pad, 'Buffer før'),
      validPad(b.postPad, r.post_pad, 'Buffer etter'),
      b.keepCount === undefined ? r.keep_count : validKeep(b.keepCount, 'Behold de siste', 999),
      b.keepDays === undefined ? r.keep_days : validKeep(b.keepDays, 'Slett etter', 3650),
      b.enabled === undefined ? r.enabled : b.enabled ? 1 : 0,
      validQuality(b.quality, isRecQuality(r.quality) ? r.quality : null),
      win.from,
      win.to,
      compress,
      compressMb,
      r.id,
    );
    // Nye buffere, ny kvalitet og ny komprimering gjelder også det som er planlagt
    const n = ruleById(r.id)!;
    run(
      `UPDATE dvr_recordings SET pre_pad = ?, post_pad = ?, quality = ?, compress = ?, compress_mb = ? WHERE rule_id = ? AND status = 'scheduled'`,
      n.pre_pad, n.post_pad, n.quality, n.compress, n.compress_mb, r.id,
    );
    // På pause, eller nytt tidsrom: planlagte opptak fra regelen fjernes (og legges inn på nytt etter regelen)
    if (!n.enabled || n.time_from !== r.time_from || n.time_to !== r.time_to) run(`DELETE FROM dvr_recordings WHERE rule_id = ? AND status = 'scheduled'`, r.id);
    void tick(deps, Date.now(), true).catch(() => undefined);
    return overview();
  });

  app.delete<{ Params: { id: string } }>('/api/livetv/recordings/rules/:id', async (req) => {
    canRecord(req);
    const r = ruleById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    deleteRule(r.id);
    return overview();
  });

  app.post<{ Params: { id: string } }>('/api/livetv/recordings/:id/cancel', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    if (r.status !== 'scheduled' && r.status !== 'recording') throw badRequest('Opptaket er ikke planlagt eller i gang');
    cancelRecording(r.id);
    return overview();
  });

  app.delete<{ Params: { id: string } }>('/api/livetv/recordings/:id', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    deleteRecording(r.id);
    return overview();
  });

  app.post<{ Params: { id: string } }>('/api/livetv/recordings/:id/commercials', async (req) => {
    requireAdmin(req);
    const r = recordingById(req.params.id);
    if (!r?.file || r.status !== 'done') throw notFound('Opptaket er ikke ferdig');
    run(`UPDATE dvr_recordings SET commercial_status = 'pending' WHERE id = ?`, r.id);
    queueCommercials(r.id);
    return overview();
  });

  /**
   * «Komprimer nå»: et ferdig opptak i komprimeringskøen. `{ compress?, compressMbPerHour? }` – utelatt: opptakets valg,
   * eller «Liten» når det er av. Kjøres etter en reklamedeteksjon som pågår, én om gangen.
   */
  app.post<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/livetv/recordings/:id/compress', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    if (!r.file || (r.status !== 'done' && r.status !== 'cancelled') || !fs.existsSync(r.file)) throw badRequest('Bare ferdige opptak kan komprimeres');
    if (r.compress_status === 'pending' || r.compress_status === 'running') throw new HttpError(409, 'Opptaket står allerede i komprimeringskøen');
    const b = req.body ?? {};
    if (b.compress === 'off') throw badRequest('Velg Liten, Middels eller Egendefinert');
    let mode = validCompress(b.compress, null) ?? effectiveCompress(r).mode;
    if (mode === 'off') mode = 'small';
    const mb = mode === 'custom' ? validCompressMb(b.compressMbPerHour, r.compress_mb ?? dvrSettings().compressMbPerHour) : null;
    run('UPDATE dvr_recordings SET compress = ?, compress_mb = ? WHERE id = ?', mode, mb, r.id);
    queueCompress(r.id);
    return overview();
  });

  /** Stopper komprimeringen (eller tar opptaket ut av køen); originalen beholdes. */
  app.delete<{ Params: { id: string } }>('/api/livetv/recordings/:id/compress', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    stopCompress(r.id);
    return overview();
  });

  /**
   * «Se fra start»: et opptak som pågår, som HLS (delene etter hverandre). Ferdige opptak spilles fra biblioteket
   * (`itemId`). Adressen er signert og gjelder i 12 timer.
   */
  app.get<{ Params: { id: string } }>('/api/livetv/recordings/:id/watch', async (req) => {
    canRecord(req);
    const r = recordingById(req.params.id);
    if (!r) throw notFound();
    if (r.status === 'done' && r.jf_item_id) return { itemId: r.jf_item_id, url: null, live: false };
    if (r.status !== 'recording') throw new HttpError(409, r.status === 'done' ? 'Opptaket er ferdig, men ligger ikke i biblioteket ennå' : 'Opptaket har ikke startet');
    return { itemId: null, url: `/api/livetv/rec/${encodeURIComponent(r.id)}/index.m3u8?${liveQuery(r.id)}`, live: true };
  });

  app.get<{ Params: { id: string }; Querystring: { x?: string; s?: string } }>('/api/livetv/rec/:id/index.m3u8', async (req, reply) => {
    if (!liveOk(req.params.id, req.query.x, req.query.s)) throw notFound();
    const r = recordingById(req.params.id);
    if (!r || (r.status !== 'recording' && !r.parts)) throw notFound('Opptaket pågår ikke lenger');
    const q = `x=${req.query.x}&s=${req.query.s}`;
    reply.header('Cache-Control', 'no-store');
    return reply.type('application/vnd.apple.mpegurl').send(livePlaylist(partPlaylists(r), (part, name) => `seg/${part}/${name}?${q}`, r.status !== 'recording'));
  });

  app.get<{ Params: { id: string; part: string; name: string }; Querystring: { x?: string; s?: string } }>('/api/livetv/rec/:id/seg/:part/:name', async (req, reply) => {
    if (!liveOk(req.params.id, req.query.x, req.query.s)) throw notFound();
    const r = recordingById(req.params.id);
    const file = r && /^\d{1,3}$/.test(req.params.part) ? partSegment(r, Number(req.params.part), req.params.name) : null;
    if (!file) throw notFound();
    reply.header('Cache-Control', 'private, max-age=3600');
    return reply.type('video/mp2t').send(fs.createReadStream(file));
  });

  // ---- Admin: opptaksmappe, buffer, standardkvalitet, grense og reklamedeteksjon ----
  app.get('/api/admin/livetv/dvr', async (req) => {
    requireAdmin(req);
    return { ...dvrSettings(), status: await dvrStatus(), seriesFolders: await seriesLibraryFolders().catch(() => []) };
  });

  app.patch<{
    Body: { folder?: string; prePad?: number; postPad?: number; commercials?: string; quality?: string; maxConcurrent?: number; compress?: string; compressMbPerHour?: number; compressCodec?: string };
  }>('/api/admin/livetv/dvr', async (req) => {
    requireAdmin(req);
    const b = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (b.folder !== undefined) {
      const f = String(b.folder).trim();
      if (!f) throw badRequest('Opptaksmappen mangler');
      try {
        patch.folder = checkFolder(f);
      } catch (e: any) {
        throw badRequest(e?.message ?? 'Mappen kan ikke brukes');
      }
    }
    if (b.prePad !== undefined) patch.prePad = validPad(b.prePad, 1, 'Buffer før');
    if (b.postPad !== undefined) patch.postPad = validPad(b.postPad, 5, 'Buffer etter');
    if (b.commercials !== undefined) {
      if (!['auto', 'ffmpeg', 'off'].includes(String(b.commercials))) throw badRequest('Reklamedeteksjon må være auto, ffmpeg eller off');
      patch.commercials = b.commercials;
    }
    if (b.quality !== undefined) {
      if (!isRecQuality(b.quality)) throw badRequest(`Standardkvalitet må være en av ${REC_QUALITIES.join(', ')}`);
      patch.quality = b.quality;
    }
    if (b.maxConcurrent !== undefined) {
      const n = Number(b.maxConcurrent);
      if (!Number.isInteger(n) || n < 0 || n > MAX_CONCURRENT) throw badRequest(`Grensen må være et heltall fra 0 (ingen grense) til ${MAX_CONCURRENT}`);
      patch.maxConcurrent = n;
    }
    if (b.compress !== undefined) {
      if (!isCompressMode(b.compress)) throw badRequest(`Komprimering må være en av ${COMPRESS_MODES.join(', ')}`);
      patch.compress = b.compress;
    }
    if (b.compressMbPerHour !== undefined) patch.compressMbPerHour = validCompressMb(b.compressMbPerHour);
    if (b.compressCodec !== undefined) {
      if (!isCompressCodec(b.compressCodec)) throw badRequest(`Kodek må være en av ${COMPRESS_CODECS.join(', ')}`);
      patch.compressCodec = b.compressCodec;
    }
    setDvrSettings(patch);
    forgetRecordingsFolder();
    forgetComskip();
    if (patch.folder && liveReady()) await ensureRecordingsLibrary(String(patch.folder)).catch(() => null);
    return { ...dvrSettings(), status: await dvrStatus(), seriesFolders: await seriesLibraryFolders().catch(() => []) };
  });
}
