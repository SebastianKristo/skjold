/**
 * Opptak (DVR) for Direkte-TV – API i docs/API.md § Opptak, oversikt i docs/DIREKTE-TV.md § Opptak.
 *
 *  - /api/livetv/recordings…          planlagte, pågående og ferdige opptak og serieregler (alle unntatt barneprofiler)
 *  - /api/admin/livetv/dvr            opptaksmappe, buffer og reklamedeteksjon (admin)
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { HttpError, badRequest, forbidden, notFound } from '../util/misc.js';
import {
  cancelRecording, checkFolder, deleteRecording, deleteRule, dvrSettings, dvrStatus, insertRecording, insertRule, queueCommercials, recordingById,
  recordings, ruleById, rules, scheduleSeries, setDvrSettings, tick, recWindow, type GuideProgram, type RecRow, type RuleRow,
} from '../livetv/dvr.js';
import { ensureRecordingsLibrary, guideFor, installDvrHooks } from '../livetv/dvrJellyfin.js';
import { channelById } from '../livetv/store.js';
import { channelsFor, liveReady, programById } from '../livetv/jellyfin.js';
import { logoBackgroundOf, logoUrlOf } from '../livetv/logos.js';
import { run } from '../db.js';
import { forgetComskip } from '../livetv/commercials.js';

const MAX_PAD = 120;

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

const iso = (v: unknown, field: string) => {
  const t = typeof v === 'number' ? v : Date.parse(String(v ?? ''));
  if (!Number.isFinite(t)) throw badRequest(`${field} mangler eller er ugyldig (bruk ISO-8601)`);
  return new Date(t).toISOString();
};

function recordingView(r: RecRow) {
  const { from, to } = recWindow(r);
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
    status: r.status,
    error: r.error,
    fileName: r.file ? r.file.split('/').pop() : null,
    size: r.size,
    restarts: r.restarts,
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

function ruleView(r: RuleRow) {
  const ch = channelById(r.channel_id);
  const recs = recordings().filter((x) => x.rule_id === r.id);
  return {
    id: r.id,
    kind: r.kind,
    channelId: r.channel_id,
    channelName: ch?.name ?? null,
    logoUrl: logoUrlOf(r.channel_id),
    logoBackground: logoBackgroundOf(r.channel_id),
    title: r.title,
    newOnly: !!r.new_only,
    prePad: r.pre_pad,
    postPad: r.post_pad,
    keepCount: r.keep_count,
    keepDays: r.keep_days,
    enabled: !!r.enabled,
    upcoming: recs.filter((x) => x.status === 'scheduled').length,
    recorded: recs.filter((x) => x.status === 'done').length,
    createdBy: r.created_by,
  };
}

async function overview() {
  return {
    status: await dvrStatus(),
    recordings: recordings().filter((r) => r.status !== 'cancelled' || r.file).map(recordingView),
    rules: rules().map(ruleView),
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
   * Nytt opptak:
   *  - `{ programId, series?, newOnly?, keepCount?, keepDays?, prePad?, postPad? }` – sendingen (eller serien: alle
   *    sendinger med samme tittel på kanalen)
   *  - `{ channelId, start, end, title? }` – manuelt opptak
   */
  app.post<{ Body: Record<string, unknown> }>('/api/livetv/recordings', async (req) => {
    canRecord(req);
    if (!liveReady() && req.body?.programId) throw new HttpError(409, 'Direkte-TV krever Jellyfin som medie-motor');
    const b = req.body ?? {};
    const s = dvrSettings();
    const prePad = validPad(b.prePad, s.prePad, 'Buffer før');
    const postPad = validPad(b.postPad, s.postPad, 'Buffer etter');
    if (typeof b.programId === 'string' && b.programId) {
      const p = await programById(req.user.id, b.programId);
      if (p.placeholder) throw badRequest('Kanalen har ingen programoversikt – bruk manuelt opptak');
      if (Date.parse(p.end) <= Date.now()) throw badRequest('Programmet er allerede ferdig');
      const row = await skjoldChannel(req, p.channelId);
      const prog: GuideProgram = { id: p.id, title: p.title, episodeTitle: p.episodeTitle, overview: p.overview, start: p.start, end: p.end, isRepeat: p.isRepeat, imageUrl: p.imageUrl };
      if (b.series === true) {
        const existing = rules().find((r) => r.channel_id === row.id && r.title.toLowerCase() === p.title.toLowerCase());
        if (existing) throw new HttpError(409, `«${p.title}» tas allerede opp som serie på ${row.name}`);
        const rule = insertRule({
          channelId: row.id, title: p.title, newOnly: b.newOnly === true, prePad, postPad,
          keepCount: validKeep(b.keepCount, 'Behold de siste', 999), keepDays: validKeep(b.keepDays, 'Slett etter', 3650), createdBy: req.user.id,
        });
        const progs = (await guideFor(row.id, new Date(), new Date(Date.now() + 8 * 86400_000)).catch(() => null)) ?? [prog];
        if (!progs.some((x) => x.id === prog.id)) progs.push(prog);
        scheduleSeries(rule, progs);
        return { rule: ruleView(ruleById(rule.id)!), overview: await overview() };
      }
      if (recordings(['scheduled', 'recording']).some((r) => r.program_id === p.id)) throw new HttpError(409, 'Programmet tas allerede opp');
      const rec = insertRecording({ kind: 'program', channel: row, program: prog, title: p.title, start: p.start, end: p.end, prePad, postPad, createdBy: req.user.id });
      void tick(deps).catch(() => undefined);
      return { recording: recordingView(rec), overview: await overview() };
    }
    if (typeof b.channelId === 'string' && b.channelId) {
      const row = await skjoldChannel(req, b.channelId);
      const start = iso(b.start, 'Start');
      const end = iso(b.end, 'Slutt');
      if (Date.parse(end) <= Date.parse(start)) throw badRequest('Slutt må være etter start');
      if (Date.parse(end) - Date.parse(start) > 12 * 3600_000) throw badRequest('Et opptak kan vare høyst 12 timer');
      if (Date.parse(end) <= Date.now()) throw badRequest('Slutt er allerede passert');
      const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 120) : `${row.name} – manuelt opptak`;
      const rec = insertRecording({ kind: 'manual', channel: row, title, start, end, prePad: validPad(b.prePad, 0, 'Buffer før'), postPad: validPad(b.postPad, 0, 'Buffer etter'), createdBy: req.user.id });
      void tick(deps).catch(() => undefined);
      return { recording: recordingView(rec), overview: await overview() };
    }
    throw badRequest('Velg et program (programId) eller kanal, start og slutt');
  });

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/livetv/recordings/rules/:id', async (req) => {
    canRecord(req);
    const r = ruleById(req.params.id);
    if (!r) throw notFound();
    canChange(req, r.created_by);
    const b = req.body ?? {};
    run(
      `UPDATE dvr_rules SET new_only = ?, pre_pad = ?, post_pad = ?, keep_count = ?, keep_days = ?, enabled = ? WHERE id = ?`,
      b.newOnly === undefined ? r.new_only : b.newOnly ? 1 : 0,
      validPad(b.prePad, r.pre_pad, 'Buffer før'),
      validPad(b.postPad, r.post_pad, 'Buffer etter'),
      b.keepCount === undefined ? r.keep_count : validKeep(b.keepCount, 'Behold de siste', 999),
      b.keepDays === undefined ? r.keep_days : validKeep(b.keepDays, 'Slett etter', 3650),
      b.enabled === undefined ? r.enabled : b.enabled ? 1 : 0,
      r.id,
    );
    // Nye buffere gjelder også det som er planlagt
    const n = ruleById(r.id)!;
    run(`UPDATE dvr_recordings SET pre_pad = ?, post_pad = ? WHERE rule_id = ? AND status = 'scheduled'`, n.pre_pad, n.post_pad, r.id);
    if (!n.enabled) run(`DELETE FROM dvr_recordings WHERE rule_id = ? AND status = 'scheduled'`, r.id);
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

  // ---- Admin: opptaksmappe, buffer og reklamedeteksjon ----
  app.get('/api/admin/livetv/dvr', async (req) => {
    requireAdmin(req);
    return { ...dvrSettings(), status: await dvrStatus() };
  });

  app.patch<{ Body: { folder?: string; prePad?: number; postPad?: number; commercials?: string } }>('/api/admin/livetv/dvr', async (req) => {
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
    setDvrSettings(patch);
    forgetComskip();
    if (patch.folder && liveReady()) await ensureRecordingsLibrary(String(patch.folder)).catch(() => null);
    return { ...dvrSettings(), status: await dvrStatus() };
  });
}

