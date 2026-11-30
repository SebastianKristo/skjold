import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { rgbaToThumbHash } from 'thumbhash';
import { exiftool } from './exif.js';

const run = promisify(execFile);

export const THUMB_SIZE = 250;
export const PREVIEW_SIZE = 1440;

export const IMAGE_EXT = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.avif', '.tif', '.tiff', '.bmp',
  '.dng', '.cr2', '.cr3', '.nef', '.arw', '.orf', '.rw2', '.raf', '.srw', '.pef', '.jxl',
]);
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v', '.3gp', '.mkv', '.avi', '.webm', '.mts', '.m2ts', '.wmv', '.mpg', '.mpeg']);

export function mediaType(name: string): 'image' | 'video' | null {
  const e = extname(name).toLowerCase();
  if (IMAGE_EXT.has(e)) return 'image';
  if (VIDEO_EXT.has(e)) return 'video';
  return null;
}

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.heic': 'image/heic', '.heif': 'image/heif', '.avif': 'image/avif', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.bmp': 'image/bmp', '.dng': 'image/x-adobe-dng', '.jxl': 'image/jxl',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v', '.3gp': 'video/3gpp', '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo', '.webm': 'video/webm', '.mts': 'video/mp2t', '.m2ts': 'video/mp2t', '.wmv': 'video/x-ms-wmv',
  '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg',
};
export const mimeFor = (name: string) => MIME[extname(name).toLowerCase()] ?? 'application/octet-stream';

const tmpFile = (ext: string) => join(tmpdir(), `skjold-bilder-${randomBytes(6).toString('hex')}${ext}`);

/**
 * Leser et bilde sharp kan bruke. sharp kan ikke HEIC (iPhone) eller alle RAW-formater, så da prøver vi
 * i rekkefølge: heif-convert (libheif), forhåndsvisningen som ligger inne i RAW-filen (exiftool), og ffmpeg.
 */
export async function decodable(path: string): Promise<{ input: string | Buffer; cleanup: () => Promise<void> }> {
  const none = async () => {};
  try {
    await sharp(path, { failOn: 'none' }).metadata();
    // metadata() lykkes noen ganger på formater sharp ikke kan dekode; prøv å lese en liten bit.
    await sharp(path, { failOn: 'none' }).resize(8, 8).raw().toBuffer();
    return { input: path, cleanup: none };
  } catch {
    /* prøv neste */
  }
  const ext = extname(path).toLowerCase();
  if (ext === '.heic' || ext === '.heif') {
    const out = tmpFile('.jpg');
    try {
      await run('heif-convert', ['-q', '92', path, out], { timeout: 120_000 });
      return { input: out, cleanup: () => rm(out, { force: true }) };
    } catch {
      await rm(out, { force: true });
    }
  }
  for (const tag of ['JpgFromRaw', 'PreviewImage', 'ThumbnailImage'] as const) {
    const out = tmpFile('.jpg');
    try {
      await exiftool().extractBinaryTag(tag, path, out);
      const s = await stat(out);
      if (s.size > 0) {
        // Forhåndsvisningen mangler ofte orienteringen; den får den fra originalen.
        return { input: await readFile(out), cleanup: () => rm(out, { force: true }) };
      }
    } catch {
      /* neste */
    }
    await rm(out, { force: true });
  }
  const out = tmpFile('.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', path, '-frames:v', '1', out], { timeout: 120_000 });
  return { input: out, cleanup: () => rm(out, { force: true }) };
}

export interface Thumbs {
  thumb: string;
  preview: string;
  thumbhash: string;
  width: number;
  height: number;
}

/**
 * Lager miniatyr (korteste side 250 px) og forhåndsvisning (lengste side 1440 px), begge webp, og
 * thumbhash (et lite bilde på ~25 byte som appen viser mens miniatyren lastes).
 * `orientation` brukes når kilden er en forhåndsvisning uten egen orientering.
 */
export async function makeThumbs(source: string, thumbPath: string, previewPath: string, orientation?: number | null): Promise<Thumbs> {
  const { input, cleanup } = await decodable(source);
  try {
    await mkdir(dirname(thumbPath), { recursive: true });
    await mkdir(dirname(previewPath), { recursive: true });
    const base = () => {
      const s = sharp(input, { failOn: 'none' });
      // rotate() uten argument bruker EXIF-orienteringen i bildet.
      return Buffer.isBuffer(input) && orientation && orientation > 1 ? s.rotate(rotationFor(orientation)) : s.rotate();
    };
    const preview = await base()
      .resize(PREVIEW_SIZE, PREVIEW_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(previewPath);
    await sharp(previewPath).resize(THUMB_SIZE, THUMB_SIZE, { fit: 'outside', withoutEnlargement: true }).webp({ quality: 75 }).toFile(thumbPath);
    const small = await sharp(previewPath).resize(100, 100, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const hash = rgbaToThumbHash(small.info.width, small.info.height, small.data);
    const meta = await base().metadata();
    const rotated = meta.orientation && meta.orientation >= 5;
    return {
      thumb: thumbPath,
      preview: previewPath,
      thumbhash: Buffer.from(hash).toString('base64'),
      width: (rotated ? meta.height : meta.width) ?? preview.width,
      height: (rotated ? meta.width : meta.height) ?? preview.height,
    };
  } finally {
    await cleanup();
  }
}

function rotationFor(o: number): number {
  if (o === 3 || o === 4) return 180;
  if (o === 6 || o === 5) return 90;
  if (o === 8 || o === 7) return 270;
  return 0;
}

// ---------- video ----------

export interface Probe {
  duration_ms: number | null;
  /** Lengden på selve videosporet (kan være kortere enn filen). */
  videoDurationMs: number | null;
  /** HDR (HLG eller PQ), f.eks. fra iPhone. */
  hdr: boolean;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  format: string | null;
}

/** «00:00:01.500000000» → sekunder (Matroska skriver varigheten slik). */
const hms = (t: string) => {
  const m = String(t).match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
};

export async function probe(path: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path], { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 });
  const j = JSON.parse(stdout) as { format?: { duration?: string; format_name?: string }; streams?: Array<Record<string, any>> };
  const v = j.streams?.find((s) => s.codec_type === 'video');
  const a = j.streams?.find((s) => s.codec_type === 'audio');
  const dur = Number(j.format?.duration ?? v?.duration);
  let width = v?.width ?? null;
  let height = v?.height ?? null;
  const rot = Math.abs(Number(v?.tags?.rotate ?? v?.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? 0));
  if ((rot === 90 || rot === 270) && width && height) [width, height] = [height, width];
  const vdur = Number(v?.duration ?? (v?.tags?.DURATION ? hms(v.tags.DURATION) : NaN));
  return {
    duration_ms: Number.isFinite(dur) ? Math.round(dur * 1000) : null,
    videoDurationMs: Number.isFinite(vdur) ? Math.round(vdur * 1000) : null,
    hdr: ['arib-std-b67', 'smpte2084'].includes(String(v?.color_transfer ?? '')),
    width,
    height,
    videoCodec: v?.codec_name ?? null,
    audioCodec: a?.codec_name ?? null,
    format: j.format?.format_name ?? null,
  };
}

/**
 * Stillbilde fra videoen: ett sekund inn (bare når videosporet er lengre enn to sekunder), ellers første bilde.
 *
 * Varigheten fra containeren kan være lengre enn videosporet (lyden varer lenger, eller et kort klipp fra iPhone).
 * Da gir `-ss` forbi slutten av videosporet ingen bilder. Noen ffmpeg-versjoner avslutter likevel med 0 uten å skrive
 * filen, andre feiler («ff_frame_thread_encoder_init failed»); begge deler fanges opp her. Det
 * var én grunn til svarte videoer: stillbildet manglet, og miniatyren ble aldri laget. Nå sjekkes filen, og det
 * prøves på nytt fra starten. HDR (HLG/PQ, 10 bit fra iPhone) tonemappes til vanlig SDR når ffmpeg har zscale, ellers
 * gjøres det om til 8 bit, så bildet ikke blir mørkt eller grått.
 */
export async function videoStill(path: string, out: string, durationMs: number | null, p?: Pick<Probe, 'videoDurationMs' | 'hdr'>): Promise<void> {
  await mkdir(dirname(out), { recursive: true });
  const dur = p?.videoDurationMs ?? durationMs;
  const tries = dur && dur > 2000 ? ['1', '0'] : ['0'];
  const filters = p?.hdr && (await hasZscale())
    ? [`${TONEMAP},format=yuv420p`, 'format=yuv420p']
    : ['format=yuv420p'];
  let last: unknown = null;
  for (const at of tries) {
    for (const vf of filters) {
      await rm(out, { force: true });
      try {
        await run('ffmpeg', ['-v', 'error', '-y', '-ss', at, '-i', path, '-map', '0:v:0', '-frames:v', '1', '-vf', vf, '-q:v', '2', out], { timeout: 120_000 });
        if ((await stat(out).catch(() => null))?.size) return;
      } catch (e) {
        last = e;
      }
    }
  }
  throw new Error(`Fikk ikke et bilde ut av videoen${last instanceof Error ? `: ${last.message.split('\n').slice(-2).join(' ').trim()}` : ''}`);
}

const TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv';
let zscale: Promise<boolean> | null = null;
/** Har ffmpeg zscale (libzimg), som trengs for å tonemappe HDR? */
export function hasZscale(): Promise<boolean> {
  zscale ??= run('ffmpeg', ['-hide_banner', '-filters'], { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 })
    .then(({ stdout }) => /\szscale\s/.test(stdout))
    .catch(() => false);
  return zscale;
}

/**
 * Lager en mp4 (h264 + aac, høyst 1080p, «faststart» så den kan strømmes) som virker i alle nettlesere og
 * telefoner. Er originalen allerede h264 i mp4, returneres null (originalen kan brukes direkte).
 */
export async function transcode(path: string, out: string, p: Probe): Promise<string | null> {
  const okVideo = p.videoCodec === 'h264';
  const okAudio = !p.audioCodec || p.audioCodec === 'aac';
  const okContainer = Boolean(p.format?.includes('mp4')) && ['.mp4', '.m4v'].includes(extname(path).toLowerCase());
  if (okVideo && okAudio && okContainer && !p.hdr && (p.height ?? 0) <= 2160) return null;
  await mkdir(dirname(out), { recursive: true });
  const scale = "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)'";
  // HDR fra iPhone (HLG/PQ, 10 bit) tonemappes til SDR, ellers blir videoen grå og blek i nettleseren.
  const vf = p.hdr && (await hasZscale()) ? `${TONEMAP},${scale}` : scale;
  await run(
    'ffmpeg',
    [
      '-v', 'error', '-y', '-i', path,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-vf', vf,
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      out,
    ],
    { timeout: 6 * 60 * 60_000 },
  );
  return out;
}
