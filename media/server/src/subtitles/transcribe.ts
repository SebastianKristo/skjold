import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { get } from '../db.js';
import { run } from '../library/probe.js';
import { enqueue } from '../tasks.js';
import { requireAdmin } from '../auth.js';
import { engineActive } from '../engine/state.js';
import { badRequest } from '../util/misc.js';
import { parseCues, toSrt } from './format.js';
import { addSubtitleFile } from './manager.js';

const langs = new Map([
  ['nor', 'no'],
  ['dan', 'da'],
  ['swe', 'sv'],
  ['fin', 'fi'],
  ['eng', 'en'],
]);
function models() {
  return fs
    .readdirSync(config.dataDir, { withFileTypes: true })
    .filter((d) => d.isFile() && /^ggml-[a-zA-Z0-9._-]{1,64}\.bin$/.test(d.name))
    .map((d) => d.name);
}
async function source(uid: string, id: string) {
  if (engineActive()) {
    const d = await (await import('../engine/jellyfin/items.js')).getDto(uid, id, { fresh: true });
    const ms = d.MediaSources?.[0];
    return { file: ms?.Path, sourceId: ms?.Id };
  }
  const ms = get<{ path: string; id: string }>(
    'SELECT id,path FROM media_sources WHERE item_id=? ORDER BY size DESC LIMIT 1',
    id,
  );
  return { file: ms?.path, sourceId: ms?.id };
}
export async function transcribe(file: string, model: string, language: string) {
  const languageCode = langs.get(language);
  if (!languageCode || !models().includes(model)) throw badRequest('Velg modell og talespråk');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-tale-'));
  const prefix = path.join(dir, 'tale');
  try {
    const result = await run(
      config.ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-i',
        file,
        '-map',
        '0:a:0',
        '-vn',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        prefix + '.wav',
      ],
      { timeoutMs: 3600000 },
    );
    if (result.code !== 0) throw Error('Kunne ikke lese første lydspor');
    const speech = await run(
      'whisper-cli',
      ['-m', path.join(config.dataDir, model), '-f', prefix + '.wav', '-l', languageCode, '-osrt', '-of', prefix],
      { timeoutMs: 12 * 3600000, maxBuffer: 8 * 1024 * 1024 },
    );
    if (speech.code !== 0 || !fs.existsSync(prefix + '.srt')) throw Error('Whisper kunne ikke lage tekst.');
    const cues = parseCues(fs.readFileSync(prefix + '.srt', 'utf8'));
    if (!cues.length) throw Error('Ingen tale funnet');
    return toSrt(cues);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
export function transcriptionRoutes(app: FastifyInstance) {
  app.get('/api/admin/transcription', async (req) => {
    requireAdmin(req);
    const available = await run('whisper-cli', ['--help'], { timeoutMs: 5000 }).then(
      (r) => r.code === 0,
      () => false,
    );
    return { available, models: models() };
  });
  app.post<{ Params: { id: string }; Body: { model: string; language: string } }>(
    '/api/items/:id/transcribe',
    async (req) => {
      requireAdmin(req);
      const { model, language } = req.body ?? {},
        id = req.params.id,
        uid = req.user.id;
      if (!langs.has(language) || !models().includes(model)) throw badRequest('Ugyldig modell eller språk');
      const jelly = engineActive();
      const { file, sourceId } = await source(uid, id);
      if (typeof file !== 'string' || !path.isAbsolute(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
        throw badRequest('Fil er ikke tilgjengelig på Media-serveren');
      const task = enqueue(
        'transcribe',
        'transcribe',
        'Lag undertekst med Whisper',
        async (progress) => {
          const valid = () => engineActive() === jelly && get('SELECT id FROM users WHERE id=? AND is_admin=1', uid);
          if (!valid()) throw Error('Tilgang endret');
          progress(0.05);
          const content = await transcribe(file, model, language);
          progress(0.95);
          if (!valid() || (await source(uid, id)).file !== file) throw Error('Kilde eller tilgang endret');
          const fileName = 'whisper.' + language + '.srt';
          if (jelly)
            await (await import('../engine/jellyfin/subtitles.js')).uploadWhisper(uid, id, content, fileName, language);
          else
            addSubtitleFile({
              itemId: id,
              mediaSourceId: sourceId,
              source: 'uploaded',
              content,
              fileName,
              language,
              title: 'Whisper',
            });
        },
        'tale:' + id + ':' + language,
      );
      return { taskId: task.id };
    },
  );
}
