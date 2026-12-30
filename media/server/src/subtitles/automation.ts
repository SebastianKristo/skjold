import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../auth.js';
import { all, get } from '../db.js';
import { engineActive } from '../engine/state.js';
import { sources, isTextSub, type SubtitleRow } from '../items.js';
import { run } from '../library/probe.js';
import { generate } from '../services/ai.js';
import { options } from '../services/options.js';
import { enqueue } from '../tasks.js';
import { badRequest } from '../util/misc.js';
import { toSrt, type Cue } from './format.js';
import { addSubtitleFile, getSubtitle, loadCues } from './manager.js';

type Track = {
  id: string;
  language: string | null;
  forced: boolean | number;
  format: string;
  source: string;
  streamIndex: number | null;
  textBased: boolean;
};
const bitmap = (t: Track) =>
  t.source === 'embedded' &&
  /^(pgs|pgssub|hdmv_pgs_subtitle|dvdsub|dvd_subtitle|vobsub|dvb|dvbsub|dvb_subtitle)$/i.test(t.format);
const helper = fileURLToPath(new URL('../../helpers/ocr.py', import.meta.url));
export async function recognize(file: string, index: number, language: string) {
  if (!path.isAbsolute(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile() || !Number.isInteger(index))
    throw badRequest('Bildesporet er ikke lokalt tilgjengelig');
  const result = await run(process.env.SKJOLD_PYTHON || 'python3', [helper, file, String(index), language], {
    timeoutMs: 7200000,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.code !== 0) throw Error('OCR feilet. Kontroller Tesseract, språkpakken og bildesporet.');
  const cues = JSON.parse(result.stdout.toString()) as Cue[];
  if (!cues.length) throw Error('Fant ingen lesbar tekst');
  return cues;
}

// Only source lines and identifiers go to the model. Timestamps remain local.
export async function translateCues(
  cues: Cue[],
  target: string,
  ask: (text: string, first: boolean) => Promise<string>,
  progress = (v: number) => {}
) {
  if (!/^[a-z]{3}$/.test(target) || !cues.length || cues.length > 5000)
    throw badRequest('Ugyldig språk eller antall tekstlinjer');
  const output: Cue[] = [];
  for (let i = 0; i < cues.length; ) {
    const rows: Record<string, string> = {};
    let j = i;
    for (; j < Math.min(i + 32, cues.length); j++) {
      const line = cues[j].text;
      if (!line.trim() || line.length > 1800) throw badRequest('Ugyldig tekstlinje');
      if (j > i && JSON.stringify(rows).length + JSON.stringify(line).length > 6500) break;
      rows['c' + j] = line;
    }
    const input = JSON.stringify({
      target,
      context: cues.slice(Math.max(0, i - 2), i).map((c) => c.text.slice(0, 300)),
      rows,
    });
    if (input.length > 12000) throw badRequest('Tekstblokken er for stor');
    const answer = await ask(input, i === 0);
    let parsed: Record<string, string>;
    try {
      parsed = JSON.parse(answer.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
    } catch {
      throw Error('Modellen returnerte ugyldig tekstformat');
    }
    if (!parsed || Array.isArray(parsed) || Object.keys(parsed).length !== j - i)
      throw Error('Modellen endret antall tekstlinjer');
    for (; i < j; i++) {
      const text = parsed['c' + i];
      if (typeof text !== 'string' || !text.trim() || text.length > 3500 || /-->|[\x00\r]|\n\s*\n/.test(text))
        throw Error('Ugyldig oversatt tekstlinje');
      output.push({ ...cues[i], text: text.trim() });
    }
    progress(i / cues.length);
  }
  return output;
}

async function media(uid: string, id: string, sourceId: string) {
  if (engineActive()) {
    const dto = await (await import('../engine/jellyfin/items.js')).getDto(uid, id, { fresh: true });
    const ms = dto.MediaSources?.find((m: { Id: string }) => m.Id === sourceId);
    if (!ms) throw badRequest('Finner ikke denne utgaven');
    const { subtitleTracks } = await import('../engine/jellyfin/map.js');
    return { file: String(ms.Path ?? ''), tracks: subtitleTracks(dto.Id, ms) as Track[] };
  }
  const src = sources(id).find((m) => m.id === sourceId);
  if (!src) throw badRequest('Finner ikke mediefilen');
  const tracks = all<SubtitleRow>(
    'SELECT * FROM subtitles WHERE item_id=? AND (media_source_id IS NULL OR media_source_id=?)',
    id,
    sourceId
  ).map((t) => ({ ...t, streamIndex: t.stream_index, textBased: isTextSub(t.format) }));
  return { file: src.path, tracks: tracks as Track[] };
}

function queue(
  uid: string,
  id: string,
  sourceId: string,
  trackId: string,
  target: string,
  auto: boolean,
  translate: boolean
) {
  const jelly = engineActive();
  const allowed = () => {
    const cfg = options();
    const user = get<{ is_admin: number; is_kid: number }>('SELECT is_admin,is_kid FROM users WHERE id=? AND active=1', uid);
    if (
      !user ||
      user.is_kid ||
      jelly !== engineActive() ||
      (!auto && !user.is_admin) ||
      !cfg.subtitleJobs ||
      (translate && (!cfg.ai || !cfg.translate)) ||
      (auto && ((translate && !cfg.autoTranslate) || (!translate && !cfg.autoOcr)))
    )
      throw badRequest('Tekstbehandling er slått av eller tilgang mangler');
    return cfg;
  };
  allowed();
  return enqueue(
    'subtitle-ai',
    'subtitle-ai',
    translate ? 'Oversetter undertekst' : 'Leser bildetekst med OCR',
    async (progress) => {
      const cfg = allowed();
      const { file, tracks } = await media(uid, id, sourceId);
      const t = tracks.find((t) => t.id === trackId);
      if (!t || (!t.textBased && !bitmap(t))) throw badRequest('Ukjent tekstspor');
      if (auto && tracks.some((s) => s.textBased && !s.forced && s.language === target)) return;
      if (auto && bitmap(t) && !cfg.autoOcr) throw badRequest('Automatisk OCR er slått av');
      if (!translate && t.textBased) throw badRequest('Sporet er allerede tekst');
      progress(0.04);
      let cues = t.textBased
        ? jelly
          ? (await (await import('../engine/jellyfin/subtitles.js')).analysisSource(t.id)).cues
          : await loadCues(getSubtitle(t.id)!)
        : await recognize(file, t.streamIndex!, t.language || 'eng');
      if (translate)
        cues = await translateCues(
          cues,
          target,
          (input, first) => {
            allowed();
            return generate(uid, 'cues', input, first);
          },
          (v) => progress(0.15 + v * 0.8)
        );
      const latest = await media(uid, id, sourceId);
      allowed();
      if (file !== latest.file || !latest.tracks.some((s) => s.id === t.id)) throw badRequest('Kilden ble endret');
      if (auto && latest.tracks.some((s) => s.textBased && !s.forced && s.language === target)) return;
      const content = toSrt(cues),
        title = translate ? 'KI-oversettelse' : 'OCR',
        fileName = title + '.' + target + '.srt';
      if (jelly)
        await (await import('../engine/jellyfin/subtitles.js')).uploadWhisper(uid, id, content, fileName, target, title);
      else
        addSubtitleFile({
          itemId: id,
          mediaSourceId: sourceId,
          source: 'uploaded',
          language: target,
          title,
          content,
          fileName,
          forced: !!t.forced,
        });
    },
    JSON.stringify(['subtitle-ai', jelly, id, sourceId, target, translate])
  );
}

export function automatic(uid: string, id: string, sourceId: string, tracks: Track[], target: string | null) {
  const cfg = options();
  if (
    !target ||
    !cfg.subtitleJobs ||
    !/^([a-z]{3})$/.test(target) ||
    tracks.some((t) => t.textBased && !t.forced && t.language === target)
  )
    return;
  const candidates = tracks.filter((t) => !t.forced);
  const local = cfg.autoOcr && candidates.find((t) => bitmap(t) && t.language === target);
  const source =
    local ||
    (cfg.autoTranslate &&
      (candidates.find((t) => t.textBased && t.language === 'eng') ??
        candidates.find((t) => t.textBased) ??
        (cfg.autoOcr && candidates.find(bitmap))));
  if (source) queue(uid, id, sourceId, source.id, target, true, !local);
}
export function subtitleAutomation(app: FastifyInstance) {
  app.post<{ Params: { id: string }; Body: { sourceId: string; trackId: string; target: string; translate: boolean } }>(
    '/api/items/:id/subtitle-job',
    async (req) => {
      requireAdmin(req);
      const b = req.body;
      if (
        !b ||
        typeof b.sourceId !== 'string' ||
        typeof b.trackId !== 'string' ||
        typeof b.translate !== 'boolean' ||
        typeof b.target !== 'string' ||
        !/^[a-z]{3}$/.test(b.target)
      )
        throw badRequest('Velg tekstspor og språk');
      const { tracks } = await media(req.user.id, req.params.id, b.sourceId);
      const track = tracks.find((t) => t.id === b.trackId);
      if (!track || (!b.translate && !bitmap(track))) throw badRequest('Ugyldig spor');
      return {
        taskId: queue(
          req.user.id,
          req.params.id,
          b.sourceId,
          b.trackId,
          b.translate ? b.target : track.language || b.target,
          false,
          b.translate
        ).id,
      };
    }
  );
}
