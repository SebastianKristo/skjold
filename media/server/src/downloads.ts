import { options } from './services/options.js';
import { checkDownload } from './services/downloadPolicy.js';
import { verifyVideo, readError } from './library/integrity.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { all, get, run, json } from './db.js';
import { config, paths } from './config.js';
import { newId, now, HttpError } from './util/misc.js';
import { qualityById, plan, videoEncoderArgs, audioEncoderArgs, markGpuToneMapFailed, type DeviceProfile } from './playback/profiles.js';
import { transcodeFfmpeg } from './admin/capabilities.js';
import type { AudioInfo, VideoInfo } from './library/probe.js';
import type { MediaSourceRow } from './items.js';
import { enqueue } from './tasks.js';
import { registerWatchedCleaner } from './downloadsTravel.js';
import { recordAlert } from './admin/alerts.js';

/** Offline files are H.264 + AAC in MP4 so they play on every device. */
const OFFLINE_DEVICE: DeviceProfile = { name: 'offline', containers: ['mp4', 'm4v', 'mov'], videoCodecs: ['h264'], audioCodecs: ['aac'] };

export interface DownloadRow {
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
  /** «slett etter sett» (1 = slettes når brukeren har sett tittelen) */
  delete_watched: number;
  created_at: string;
}

const fileFor = (key: string) => path.join(paths.downloads, `${key}.mp4`);

export function downloadFilePath(d: DownloadRow): string | null {
  if (d.status !== 'ready' || !d.file_key) return null;
  if (d.file_key.startsWith('source:')) {
    return get<{ path: string }>('SELECT path FROM media_sources WHERE id = ?', d.media_source_id)?.path ?? null;
  }
  return fileFor(d.file_key);
}

export function createDownload(userId: string, itemId: string, qualityId: string, audioIndex: number | null, deleteWatched = false): DownloadRow {
  const src = get<MediaSourceRow>('SELECT * FROM media_sources WHERE item_id = ? ORDER BY size DESC LIMIT 1', itemId);
  if (!src) throw new HttpError(404, 'Ingen mediefil for dette elementet');
  const quality = qualityById(qualityId);
  const existing = get<DownloadRow>(
    "SELECT * FROM downloads WHERE user_id = ? AND item_id = ? AND quality = ? AND COALESCE(audio_index, -1) = COALESCE(?, -1) AND status != 'failed'",
    userId, itemId, quality.id, audioIndex,
  );
  if (existing) {
    if (!!existing.delete_watched !== deleteWatched) run('UPDATE downloads SET delete_watched = ? WHERE id = ?', deleteWatched ? 1 : 0, existing.id);
    return get<DownloadRow>('SELECT * FROM downloads WHERE id = ?', existing.id)!;
  }
  checkDownload(userId,'downloads');
  const id = newId();
  run(
    'INSERT INTO downloads (id, user_id, item_id, media_source_id, quality, audio_index, status, progress, delete_watched, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
    id, userId, itemId, src.id, quality.id, audioIndex, 'queued', deleteWatched ? 1 : 0, now(),
  );
  const row = get<DownloadRow>('SELECT * FROM downloads WHERE id = ?', id)!;
  schedule(row, src);
  return get<DownloadRow>('SELECT * FROM downloads WHERE id = ?', id)!;
}

function schedule(d: DownloadRow, src: MediaSourceRow) {
  const quality = qualityById(d.quality);
  const video = json<VideoInfo | null>(src.video, null);
  const audio = json<AudioInfo[]>(src.audio, []);
  const p = plan({
    container: src.container, bitrate: src.bitrate, video, audio, device: OFFLINE_DEVICE, quality, audioIndex: d.audio_index, burnSubStream: null,
  });
  if (quality.id === 'original' && p.method === 'direct') {
    run("UPDATE downloads SET status = 'ready', progress = 1, file_key = ?, size = ? WHERE id = ?", `source:${src.id}`, src.size, d.id);
    return;
  }
  const key = `verified-${src.id}-${quality.id}-a${p.audioIndex}`;
  if(!options().convert){
    run("UPDATE downloads SET status='failed',error='Omkoding av nedlastinger er slått av' WHERE id=?",d.id);
    return;
  }
  const target = fileFor(key);
  if (fs.existsSync(target)) {
    run("UPDATE downloads SET status = 'ready', progress = 1, file_key = ?, size = ? WHERE id = ?", key, fs.statSync(target).size, d.id);
    return;
  }
  run('UPDATE downloads SET file_key = ? WHERE id = ?', key, d.id);
  const item = get<{ title: string }>('SELECT title FROM items WHERE id = ?', d.item_id);
  enqueue('downloads', 'download', `Konverterer for nedlasting: ${item?.title ?? ''}`, async (progress) => {
    const waiting = all<{ id: string }>("SELECT id FROM downloads WHERE file_key = ? AND status IN ('queued','processing')", key);
    if (!waiting.length) return; // cancelled
    if (fs.existsSync(target)) return markReady(key, target);
    run("UPDATE downloads SET status = 'processing' WHERE file_key = ?", key);
    const tmp = `${target}.part`;
    const args = ['-hide_banner', '-v', 'error', '-nostdin', '-y', '-progress', 'pipe:1'];
    const venc = p.videoCopy ? null : videoEncoderArgs(p, {});
    if (venc) args.push(...venc.pre);
    args.push('-i', src.path, '-map_metadata', '-1', '-map', '0:V:0');
    if (venc) {
      if (venc.filters.length) args.push('-vf', venc.filters.join(','));
      args.push(...venc.enc);
    } else args.push('-c:v', 'copy');
    args.push('-map', `0:a:${p.audioIndex}?`, ...(p.audioCopy && audio[p.audioIndex]?.codec === 'aac' ? ['-c:a', 'copy'] : audioEncoderArgs({ ...p, audioCopy: false })));
    args.push('-sn', '-movflags', '+faststart', '-f', 'mp4', tmp);
    const convert = () => new Promise<void>((resolve, reject) => {
      const proc = spawn(transcodeFfmpeg(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
      // Tonemapping på grafikkortet feilet: neste forsøk bruker prosessoren.
      if (venc?.toneMap === 'gpu') proc.on('exit', (code, signal) => { if (code && signal !== 'SIGKILL') markGpuToneMapFailed(); });
      let err = '';
      let broken = false;
      proc.stderr.on('data', x => { err = (err + x.toString()).slice(-4000); broken ||= readError(err); });
      let lastWrite = 0;
      proc.stdout.on('data', (buf: Buffer) => {
        const m = buf.toString().match(/out_time_us=(\d+)/g);
        if (!m) return;
        const us = Number(m[m.length - 1]!.split('=')[1]);
        const frac = Math.min(0.99, us / 1e6 / Math.max(1, src.duration));
        progress(frac);
        if (Date.now() - lastWrite > 1000) {
          lastWrite = Date.now();
          run("UPDATE downloads SET progress = ? WHERE file_key = ? AND status = 'processing'", frac, key);
          const still = get<{ c: number }>("SELECT COUNT(*) AS c FROM downloads WHERE file_key = ? AND status = 'processing'", key)!.c;
          if (!still) proc.kill('SIGKILL');
        }
      });
      proc.once('error', reject);
      proc.on('close', code => code === 0 && !broken ? resolve() : reject(new Error('Kunne ikke lese eller konvertere hele videoen.')));
    });
    const prepare = async () => {
      if (!get("SELECT id FROM downloads WHERE file_key = ? AND status = 'processing'", key)) throw new Error('Avbrutt');
      await convert();
      await verifyVideo(tmp, src.duration);
    };
    await prepare().catch(async error => {
      if (!get("SELECT id FROM downloads WHERE file_key = ? AND status = 'processing'", key)) throw error;
      fs.rmSync(tmp, { force: true });
      await new Promise(resolve => setTimeout(resolve, 1000));
      await prepare();
    }).then(() => fs.renameSync(tmp, target)).catch((e) => {
      fs.rmSync(tmp, { force: true });
      run("UPDATE downloads SET status = 'failed', error = ? WHERE file_key = ? AND status = 'processing'", String(e.message).slice(0, 500), key);
      if (String(e?.message) !== 'Avbrutt') recordAlert('error', 'ffmpeg', `Nedlastingen feilet: ${String(e?.message ?? e).trim().split('\n').pop()?.slice(0, 200) ?? ''}`, { action: 'download' });
      throw e;
    });
    markReady(key, target);
  }, undefined, { item: item?.title ?? null });
}

function markReady(key: string, file: string) {
  run("UPDATE downloads SET status = 'ready', progress = 1, size = ? WHERE file_key = ?", fs.statSync(file).size, key);
}

export function deleteDownload(d: DownloadRow) {
  run('DELETE FROM downloads WHERE id = ?', d.id);
  if (d.file_key && !d.file_key.startsWith('source:')) {
    const others = get<{ c: number }>('SELECT COUNT(*) AS c FROM downloads WHERE file_key = ?', d.file_key)!.c;
    if (!others) {
      fs.rmSync(fileFor(d.file_key), { force: true });
      fs.rmSync(`${fileFor(d.file_key)}.part`, { force: true });
    }
  }
}

/** On start: requeue interrupted jobs. */
export function resumeDownloads() {
  const rows = all<DownloadRow>("SELECT * FROM downloads WHERE status IN ('queued','processing')");
  const done = new Set<string>();
  for (const d of rows) {
    if (d.file_key && done.has(d.file_key)) continue;
    const src = get<MediaSourceRow>('SELECT * FROM media_sources WHERE id = ?', d.media_source_id);
    if (!src) {
      run("UPDATE downloads SET status = 'failed', error = 'Kildefil mangler' WHERE id = ?", d.id);
      continue;
    }
    run("UPDATE downloads SET status = 'queued' WHERE id = ?", d.id);
    if (d.file_key) done.add(d.file_key);
    schedule(d, src);
  }
}

// «Slett etter sett» i innebygd modus: progress-ruten (routes/playback.ts) melder fra når en tittel er sett ferdig.
registerWatchedCleaner({
  pending: (userId, itemId) => !!get('SELECT 1 FROM downloads WHERE user_id = ? AND item_id = ? AND delete_watched = 1', userId, itemId),
  isPlayed: async (userId, itemId) => !!get<{ played: number }>('SELECT played FROM user_data WHERE user_id = ? AND item_id = ?', userId, itemId)?.played,
  remove: (userId, itemId) => {
    const rows = all<DownloadRow>('SELECT * FROM downloads WHERE user_id = ? AND item_id = ? AND delete_watched = 1', userId, itemId);
    for (const d of rows) deleteDownload(d);
    return rows.length;
  },
});
