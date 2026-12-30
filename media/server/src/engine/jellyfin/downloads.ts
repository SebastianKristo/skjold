import { options } from '../../services/options.js';
import { checkDownload } from '../../services/downloadPolicy.js';
import { verifyVideo, readError } from '../../library/integrity.js';
/**
 * Offline downloads in engine mode. «Original» (and files that already play everywhere) is the file itself. Smaller
 * qualities are transcoded by **Jellyfin** (progressive stream, H.264/AAC in MKV at the chosen height and bitrate);
 * Skjold's ffmpeg only copies that stream into an MP4 with faststart. If Jellyfin's transcode fails, Skjold converts
 * the file itself as before (the source path from Jellyfin, or Jellyfin's static stream when the path isn't visible).
 * Travel presets, size estimates and «slett etter sett»: downloadsTravel.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { all, get, run } from '../../db.js';
import { config, paths } from '../../config.js';
import { newId, now, notFound, badRequest, HttpError } from '../../util/misc.js';
import { qualityById, plan, videoEncoderArgs, audioEncoderArgs, markGpuToneMapFailed, type DeviceProfile, type ToneMapPath } from '../../playback/profiles.js';
import { transcodeFfmpeg } from '../../admin/capabilities.js';
import { enqueue } from '../../tasks.js';
import { sendFileRange } from '../../routes/playback.js';
import { on, PASS } from '../router.js';
import { authHeader, baseUrl, getTarget, seconds } from './client.js';
import { audioStreams, containerOf, subtitleTracks, summary, videoStream, type Dto } from './map.js';
import { getDto, episodesOf } from './items.js';
import './store.js';
import { estimateBytes, presetFor, readDeleteWatched, registerWatchedCleaner, resolveQuality } from '../../downloadsTravel.js';
import { recordAlert } from '../../admin/alerts.js';

const OFFLINE_DEVICE: DeviceProfile = { name: 'offline', containers: ['mp4', 'm4v', 'mov'], videoCodecs: ['h264'], audioCodecs: ['aac'] };
const fileFor = (key: string) => path.join(paths.downloads, `${key}.mp4`);

interface Row {
  id: string;
  user_id: string;
  item_id: string;
  media_source_id: string;
  quality: string;
  audio_index: number | null;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  progress: number;
  file_key: string | null;
  size: number | null;
  error: string | null;
  item_json: string | null;
  delete_watched: number;
  created_at: string;
}

const isEngineDownload = (id: string) => !!get('SELECT id FROM jf_downloads WHERE id = ?', id);

function input(ms: Dto): { args: string[]; local: boolean } {
  if (ms.Path && fs.existsSync(ms.Path)) return { args: ['-i', ms.Path], local: true };
  const t = getTarget();
  return {
    args: ['-headers', `Authorization: ${authHeader(t?.apiKey)}\r\n`, '-i', `${baseUrl()}/Videos/${ms.Id}/stream?static=true&mediaSourceId=${ms.Id}`],
    local: false,
  };
}

/**
 * Jellyfin's own transcode of the media source: H.264 + AAC (stereo) in MKV, scaled to the quality's height and
 * bitrate. Exported for the tests.
 */
export function jellyfinTranscodeUrl(itemId: string, msId: string, q: { maxHeight: number | null; videoBitrate: number | null; audioBitrate: number | null }, audioStreamIndex: number | null): string {
  const qs = new URLSearchParams({
    MediaSourceId: msId,
    Static: 'false',
    Container: 'mkv',
    VideoCodec: 'h264',
    AudioCodec: 'aac',
    AudioChannels: '2',
    DeviceId: 'skjold-nedlasting',
    BreakOnNonKeyFrames: 'false',
  });
  if (q.maxHeight) qs.set('MaxHeight', String(q.maxHeight));
  if (q.videoBitrate) qs.set('VideoBitrate', String(q.videoBitrate * 1000));
  if (q.audioBitrate) qs.set('AudioBitrate', String(q.audioBitrate * 1000));
  if (audioStreamIndex != null) qs.set('AudioStreamIndex', String(audioStreamIndex));
  return `${baseUrl()}/Videos/${itemId}/stream.mkv?${qs}`;
}

export async function create(userId: string, d: Dto, qualityId: string, audioIndex: number | null, deleteWatched = false): Promise<Row> {
  const ms = d.MediaSources?.[0];
  if (!ms) throw new HttpError(404, 'Ingen mediefil for dette elementet');
  const quality = qualityById(qualityId);
  const existing = get<Row>(
    "SELECT * FROM jf_downloads WHERE user_id = ? AND item_id = ? AND quality = ? AND COALESCE(audio_index, -1) = COALESCE(?, -1) AND status != 'failed'",
    userId, d.Id, quality.id, audioIndex,
  );
  if (existing) {
    if (!!existing.delete_watched !== deleteWatched) run('UPDATE jf_downloads SET delete_watched = ? WHERE id = ?', deleteWatched ? 1 : 0, existing.id);
    return get<Row>('SELECT * FROM jf_downloads WHERE id = ?', existing.id)!;
  }
  checkDownload(userId,'jf_downloads');
  const id = newId();
  run(
    'INSERT INTO jf_downloads (id, user_id, item_id, media_source_id, quality, audio_index, status, progress, item_json, delete_watched, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
    id, userId, d.Id, ms.Id, quality.id, audioIndex, 'queued', JSON.stringify(summary(d)), deleteWatched ? 1 : 0, now(),
  );
  schedule(get<Row>('SELECT * FROM jf_downloads WHERE id = ?', id)!, ms);
  return get<Row>('SELECT * FROM jf_downloads WHERE id = ?', id)!;
}

function schedule(d: Row, ms: Dto) {
  const quality = qualityById(d.quality);
  const video = videoStream(ms.MediaStreams);
  const audio = audioStreams(ms.MediaStreams).map((a) => ({ ...a, audioIndex: a.index, index: a.jfIndex }));
  const duration = seconds(ms.RunTimeTicks);
  const p = plan({
    container: containerOf(ms.Container), bitrate: ms.Bitrate ?? 0, video, audio, device: OFFLINE_DEVICE, quality, audioIndex: d.audio_index, burnSubStream: null,
  });
  if (quality.id === 'original' && p.method === 'direct') {
    run("UPDATE jf_downloads SET status = 'ready', progress = 1, file_key = ?, size = ? WHERE id = ?", `source:${ms.Id}`, ms.Size ?? null, d.id);
    return;
  }
  const key = `verified-jf-${ms.Id}-${quality.id}-a${p.audioIndex}`;
  if(!options().convert){
    run("UPDATE jf_downloads SET status='failed',error='Omkoding av nedlastinger er slått av' WHERE id=?",d.id);
    return;
  }
  const target = fileFor(key);
  if (fs.existsSync(target)) {
    run("UPDATE jf_downloads SET status = 'ready', progress = 1, file_key = ?, size = ? WHERE id = ?", key, fs.statSync(target).size, d.id);
    return;
  }
  run('UPDATE jf_downloads SET file_key = ? WHERE id = ?', key, d.id);
  enqueue('downloads', 'download', `Konverterer for nedlasting: ${ms.Name ?? ''}`, async (progress) => {
    const waiting = all<{ id: string }>("SELECT id FROM jf_downloads WHERE file_key = ? AND status IN ('queued','processing')", key);
    if (!waiting.length) return;
    run("UPDATE jf_downloads SET status = 'processing' WHERE file_key = ?", key);
    const tmp = `${target}.part`;
    // Skjold converts the file itself (the way it always did) – used directly when only remuxing, or as a fallback.
    let localToneMap: ToneMapPath = null;
    const localArgs = () => {
      const args: string[] = [];
      const venc = p.videoCopy ? null : videoEncoderArgs(p, {});
      localToneMap = venc?.toneMap ?? null;
      if (venc) args.push(...venc.pre);
      args.push(...input(ms).args, '-map_metadata', '-1', '-map', '0:V:0');
      if (venc) {
        if (venc.filters.length) args.push('-vf', venc.filters.join(','));
        args.push(...venc.enc);
      } else args.push('-c:v', 'copy');
      args.push('-map', `0:a:${p.audioIndex}?`, ...(p.audioCopy && audio[p.audioIndex]?.codec === 'aac' ? ['-c:a', 'copy'] : audioEncoderArgs({ ...p, audioCopy: false })));
      return args;
    };
    // Jellyfin transcodes (it is the engine); we only copy its stream into MP4.
    const jellyfinArgs = () => {
      const t = getTarget();
      const url = jellyfinTranscodeUrl(d.item_id, ms.Id, quality, audio[p.audioIndex]?.index ?? null);
      return ['-headers', `Authorization: ${authHeader(t?.apiKey)}\r\n`, '-i', url, '-map_metadata', '-1', '-map', '0:V:0', '-map', '0:a:0?', '-c', 'copy'];
    };
    // Skjolds egen omkoding bruker omkodings-ffmpeg (Silo FFmpeg i Docker-imaget); kopien fra Jellyfin bruker den vanlige.
    const runFfmpeg = (inputArgs: string[], bin = config.ffmpeg) =>
      new Promise<void>((resolve, reject) => {
        const args = ['-hide_banner', '-v', 'error', '-nostdin', '-y', '-progress', 'pipe:1', ...inputArgs, '-sn', '-movflags', '+faststart', '-f', 'mp4', tmp];
        const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let err = '';
        let broken = false;
        proc.stderr.on('data', x => { err = (err + x.toString()).slice(-4000); broken ||= readError(err); });
        let lastWrite = 0;
        proc.stdout.on('data', (buf: Buffer) => {
          const m = buf.toString().match(/out_time_us=(\d+)/g);
          if (!m) return;
          const frac = Math.min(0.99, Number(m[m.length - 1]!.split('=')[1]) / 1e6 / Math.max(1, duration));
          progress(frac);
          if (Date.now() - lastWrite > 1000) {
            lastWrite = Date.now();
            run("UPDATE jf_downloads SET progress = ? WHERE file_key = ? AND status = 'processing'", frac, key);
            if (!get<{ c: number }>("SELECT COUNT(*) AS c FROM jf_downloads WHERE file_key = ? AND status = 'processing'", key)!.c) proc.kill('SIGKILL');
          }
        });
        proc.once('error', reject);
        proc.on('close', code => code === 0 && !broken ? resolve() : reject(new Error('Kunne ikke lese eller konvertere hele videoen.')));
      }).then(() => verifyVideo(tmp, duration ?? 0));
    const stillWanted = () => !!get<{ c: number }>("SELECT COUNT(*) AS c FROM jf_downloads WHERE file_key = ? AND status = 'processing'", key)!.c;
    await (async () => {
      if (!p.videoCopy) {
        try {
          return await runFfmpeg(jellyfinArgs());
        } catch {
          fs.rmSync(tmp, { force: true });
          if (!stillWanted()) throw new Error('Avbrutt');
          run("UPDATE jf_downloads SET progress = 0 WHERE file_key = ? AND status = 'processing'", key);
        }
      }
      try {
        await runFfmpeg(localArgs(), transcodeFfmpeg());
      } catch (e) {
        // Tonemapping på grafikkortet feilet: prøv én gang til på prosessoren.
        if (!stillWanted() || (localToneMap !== 'gpu' && !p.videoCopy)) throw e;
        if (localToneMap === 'gpu') markGpuToneMapFailed();
        fs.rmSync(tmp, { force: true });
        await runFfmpeg(localArgs(), transcodeFfmpeg());
      }
    })().then(() => {
      if (!stillWanted()) throw new Error('Avbrutt');
      fs.renameSync(tmp, target);
    }).catch((e) => {
      fs.rmSync(tmp, { force: true });
      run("UPDATE jf_downloads SET status = 'failed', error = ? WHERE file_key = ? AND status = 'processing'", String(e.message).slice(0, 500), key);
      if (String(e?.message) !== 'Avbrutt') recordAlert('error', 'ffmpeg', `Nedlastingen feilet: ${String(e?.message ?? e).trim().split('\n').pop()?.slice(0, 200) ?? ''}`, { action: 'download' });
      throw e;
    });
    run("UPDATE jf_downloads SET status = 'ready', progress = 1, size = ? WHERE file_key = ?", fs.statSync(target).size, key);
  }, undefined, { item: ms.Name ?? null });
}

async function view(d: Row, userId: string) {
  const dto = await getDto(userId, d.item_id).catch(() => null);
  const ms = dto?.MediaSources?.find((m: Dto) => m.Id === d.media_source_id) ?? dto?.MediaSources?.[0];
  return {
    id: d.id,
    itemId: d.item_id,
    quality: d.quality,
    preset: presetFor(d.quality),
    deleteWatched: !!d.delete_watched,
    status: d.status,
    progress: d.progress,
    size: d.size,
    error: d.error,
    createdAt: d.created_at,
    fileUrl: d.status === 'ready' ? `/api/downloads/${d.id}/file` : null,
    item: dto ? summary(dto) : d.item_json ? JSON.parse(d.item_json) : null,
    subtitles: ms ? subtitleTracks(d.item_id, ms).filter((s) => s.textBased) : [],
  };
}

function removeRow(d: Row) {
  run('DELETE FROM jf_downloads WHERE id = ?', d.id);
  if (d.file_key && !d.file_key.startsWith('source:') && !get<{ c: number }>('SELECT COUNT(*) AS c FROM jf_downloads WHERE file_key = ?', d.file_key)!.c) {
    fs.rmSync(fileFor(d.file_key), { force: true });
    fs.rmSync(`${fileFor(d.file_key)}.part`, { force: true });
  }
}

/** The film / episode itself, or the (non-virtual) episodes of a season / show. */
async function targetsOf(userId: string, d: Dto): Promise<Dto[]> {
  if (d.Type === 'Movie' || d.Type === 'Episode') return [d];
  if (d.Type !== 'Series' && d.Type !== 'Season') return [];
  return (await episodesOf(userId, d.SeriesId ?? d.Id, d.Type === 'Season' ? { seasonId: d.Id } : {})).filter((e) => e.LocationType !== 'Virtual');
}

// «Slett etter sett» i Jellyfin-modus: «played» fra playback.ts / browse.ts, eller «stop» når Jellyfin sier at den er sett.
registerWatchedCleaner({
  pending: (userId, itemId) => !!get('SELECT 1 FROM jf_downloads WHERE user_id = ? AND item_id = ? AND delete_watched = 1', userId, itemId),
  isPlayed: async (userId, itemId) => !!(await getDto(userId, itemId, { fresh: true }).catch(() => null))?.UserData?.Played,
  remove: (userId, itemId) => {
    const rows = all<Row>('SELECT * FROM jf_downloads WHERE user_id = ? AND item_id = ? AND delete_watched = 1', userId, itemId);
    rows.forEach(removeRow);
    return rows.length;
  },
});
export function registerDownloads() {
  on('GET', '/api/downloads/estimate', async (req) => {
    const q = (req.query ?? {}) as { itemId?: string; quality?: string };
    const d = await getDto(req.user.id, String(q.itemId ?? '')).catch(() => null);
    if (!d) throw notFound();
    const quality = resolveQuality(q.quality, req.user.preferences.qualityCellular ?? '720p-3');
    const eps = await targetsOf(req.user.id, d);
    let bytes = 0;
    let known = 0;
    for (const e of eps) {
      const ms = e.MediaSources?.[0];
      const b = estimateBytes(quality, { size: ms?.Size ?? null, duration: seconds(ms?.RunTimeTicks ?? e.RunTimeTicks) || null });
      if (b != null) {
        bytes += b;
        known++;
      }
    }
    return { itemId: d.Id, quality, count: eps.length, bytes: known ? bytes : null };
  });

  on('POST', '/api/downloads', async (req) => {
    const b = (req.body ?? {}) as { itemId: string; quality?: string; audioIndex?: number; deleteWatched?: boolean };
    const d = await getDto(req.user.id, b.itemId).catch(() => null);
    if (!d) throw notFound();
    const quality = resolveQuality(b.quality, req.user.preferences.qualityCellular ?? '720p-3');
    const deleteWatched = readDeleteWatched(b.deleteWatched, !!req.user.preferences.downloadsDeleteWatched);
    if (d.Type === 'Movie' || d.Type === 'Episode') return view(await create(req.user.id, d, quality, b.audioIndex ?? null, deleteWatched), req.user.id);
    const eps = await targetsOf(req.user.id, d);
    if (!eps.length) throw badRequest('Ingen episoder å laste ned');
    const out = [];
    for (const e of eps) out.push(await view(await create(req.user.id, await getDto(req.user.id, e.Id), quality, b.audioIndex ?? null, deleteWatched), req.user.id));
    return out;
  });

  on('GET', '/api/downloads', async (req) =>
    Promise.all(all<Row>('SELECT * FROM jf_downloads WHERE user_id = ? ORDER BY created_at DESC', req.user.id).map((d) => view(d, req.user.id))),
  );

  const own = (id: string, userId: string) => {
    const d = get<Row>('SELECT * FROM jf_downloads WHERE id = ? AND user_id = ?', id, userId);
    if (!d) throw notFound();
    return d;
  };

  on('GET', '/api/downloads/:id', async (req, _r, p) => (isEngineDownload(p.id!) ? view(own(p.id!, req.user.id), req.user.id) : PASS));

  on('GET', '/api/downloads/:id/file', async (req, reply, p) => {
    if (!isEngineDownload(p.id!)) return PASS;
    const d = own(p.id!, req.user.id);
    if (d.status !== 'ready' || !d.file_key) throw notFound('Ikke klar ennå');
    const item = d.item_json ? JSON.parse(d.item_json) : null;
    let file: string;
    if (d.file_key.startsWith('source:')) {
      const dto = await getDto(req.user.id, d.item_id);
      const ms = dto.MediaSources?.find((m: Dto) => m.Id === d.media_source_id) ?? dto.MediaSources?.[0];
      if (!ms?.Path || !fs.existsSync(ms.Path)) {
        reply.redirect(`/api/stream/${d.media_source_id}?download=1${(req.query as any).token ? `&token=${encodeURIComponent((req.query as any).token)}` : ''}`);
        return reply;
      }
      file = ms.Path;
    } else file = fileFor(d.file_key);
    const name = item
      ? (item.showTitle
          ? `${item.showTitle} - S${String(item.seasonNumber).padStart(2, '0')}E${String(item.episodeNumber).padStart(2, '0')} - ${item.title}`
          : `${item.title}${item.year ? ` (${item.year})` : ''}`) + path.extname(file)
      : path.basename(file);
    return sendFileRange(req, reply, file, file.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream', name.replace(/[/\\]/g, '-'));
  });

  on('PATCH', '/api/downloads/:id', async (req, _r, p) => {
    if (!isEngineDownload(p.id!)) return PASS;
    const d = own(p.id!, req.user.id);
    const v = (req.body as { deleteWatched?: unknown } | null)?.deleteWatched;
    if (typeof v !== 'boolean') throw badRequest('deleteWatched må være true eller false');
    run('UPDATE jf_downloads SET delete_watched = ? WHERE id = ?', v ? 1 : 0, d.id);
    return view(own(d.id, req.user.id), req.user.id);
  });

  on('DELETE', '/api/downloads/:id', async (req, _r, p) => {
    if (!isEngineDownload(p.id!)) return PASS;
    removeRow(own(p.id!, req.user.id));
    return { ok: true };
  });
}

/** Requeue interrupted engine download jobs (called once the engine is ready). */
export async function resumeEngineDownloads(getMs: (itemId: string, msId: string) => Promise<Dto | null>) {
  const rows = all<Row>("SELECT * FROM jf_downloads WHERE status IN ('queued','processing')");
  const done = new Set<string>();
  for (const d of rows) {
    if (d.file_key && done.has(d.file_key)) continue;
    const ms = await getMs(d.item_id, d.media_source_id).catch(() => null);
    if (!ms) {
      run("UPDATE jf_downloads SET status = 'failed', error = 'Kildefil mangler' WHERE id = ?", d.id);
      continue;
    }
    run("UPDATE jf_downloads SET status = 'queued' WHERE id = ?", d.id);
    if (d.file_key) done.add(d.file_key);
    schedule(d, ms);
  }
}
