import type { AudioInfo, VideoInfo } from '../library/probe.js';
import { getSettings } from '../settings.js';
import { x264For } from '../admin/mediaSettings.js';
import { hasTranscodeFilter } from '../admin/capabilities.js';

export interface Quality {
  id: string;
  label: string;
  maxHeight: number | null;
  videoBitrate: number | null; // kbps
  audioBitrate: number | null; // kbps
}

export const QUALITIES: Quality[] = [
  { id: 'original', label: 'Original', maxHeight: null, videoBitrate: null, audioBitrate: null },
  { id: '1080p-20', label: '1080p (20 Mbps)', maxHeight: 1080, videoBitrate: 20000, audioBitrate: 256 },
  { id: '1080p-8', label: '1080p (8 Mbps)', maxHeight: 1080, videoBitrate: 8000, audioBitrate: 192 },
  { id: '1080p-4', label: '1080p (4 Mbps)', maxHeight: 1080, videoBitrate: 4000, audioBitrate: 160 },
  { id: '1080p-2', label: '1080p (2 Mbps)', maxHeight: 1080, videoBitrate: 2000, audioBitrate: 128 },
  { id: '720p-3', label: '720p (3 Mbps)', maxHeight: 720, videoBitrate: 3000, audioBitrate: 128 },
  { id: '720p-2', label: '720p (2 Mbps)', maxHeight: 720, videoBitrate: 2000, audioBitrate: 128 },
  { id: '720p-1.5', label: '720p (1,5 Mbps)', maxHeight: 720, videoBitrate: 1500, audioBitrate: 128 },
  { id: '480p-1', label: '480p (1 Mbps)', maxHeight: 480, videoBitrate: 1000, audioBitrate: 96 },
  { id: '360p-0.5', label: '360p (0,5 Mbps)', maxHeight: 360, videoBitrate: 500, audioBitrate: 64 },
];

export const qualityById = (id: string | undefined) => QUALITIES.find((q) => q.id === id) ?? QUALITIES[0]!;

export interface DeviceProfile {
  name: string;
  containers: string[];
  videoCodecs: string[];
  audioCodecs: string[];
  maxHeight?: number;
  supportsHdr?: boolean;
  /** Highest H.264 level (ffprobe units, 41 = 4.1) the device decodes – e.g. Chromecast (`cast` profile). */
  maxH264Level?: number;
  /**
   * Exact direct-play combinations (the web client asks the browser with canPlayType per container). When present,
   * a file is only played directly if its container AND video AND audio codec are in one entry – `containers` ×
   * `videoCodecs` × `audioCodecs` would allow e.g. HEVC in WebM or AC-3 in MP4 when the browser can't play that.
   */
  directPlay?: DirectPlayEntry[];
  /** Codecs the HLS player can decode (MSE for hls.js) – used for remux / transcode output. Default: videoCodecs / audioCodecs. */
  hlsVideoCodecs?: string[];
  hlsAudioCodecs?: string[];
  /**
   * HDR-formatene skjermen viser, med Jellyfins navn (`SDR`, `HDR10`, `HDR10Plus`, `HLG`, `DOVI`, `DOVIWithHDR10` …).
   * Apple-appene sender dem fra `AVPlayer.availableHDRModes`. Brukes bare når `supportsHdr` er sann: da får Jellyfin
   * vite at klienten tar Dolby Vision (remux beholder DV-laget og merkes `dvh1`), og en profil klienten ikke tar
   * (f.eks. DV profil 7) remuxes som HDR10 i stedet. Uten feltet gjelder den gamle oppførselen (alt HDR godtas).
   */
  videoRangeTypes?: string[];
}

export interface DirectPlayEntry {
  container: string;
  videoCodecs: string[];
  audioCodecs: string[];
}

const lc = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x).toLowerCase()).filter(Boolean) : []);

/**
 * Can the device play this file as it is? Container (Jellyfin may report a list, e.g. "mov,mp4,m4a"), video and audio
 * codec are checked against the device profile – the exact `directPlay` combinations when the client sent them.
 */
export function deviceCanDirectPlay(device: DeviceProfile, container: string, videoCodec: string | null, audioCodec: string | null): boolean {
  const conts = container.toLowerCase().split(',').map((c) => c.trim()).filter(Boolean);
  if (!conts.length) return false;
  const fits = (e: { containers: string[]; video: string[]; audio: string[] }) =>
    conts.some((c) => e.containers.includes(c)) && (!videoCodec || e.video.includes(videoCodec.toLowerCase())) && (!audioCodec || e.audio.includes(audioCodec.toLowerCase()));
  if (Array.isArray(device.directPlay) && device.directPlay.length) {
    return device.directPlay.some((e) => fits({ containers: lc(String(e?.container ?? '').split(',')), video: lc(e?.videoCodecs), audio: lc(e?.audioCodecs) }));
  }
  return fits({ containers: lc(device.containers), video: lc(device.videoCodecs), audio: lc(device.audioCodecs) });
}

export const DEFAULT_PROFILE: DeviceProfile = {
  name: 'generic',
  containers: ['mp4', 'm4v', 'mov'],
  videoCodecs: ['h264'],
  audioCodecs: ['aac', 'mp3'],
};

/** Audio codecs that can be stream-copied into MPEG-TS HLS segments. */
const HLS_TS_AUDIO = new Set(['aac', 'mp3', 'ac3', 'eac3']);

export interface EncodePlan {
  method: 'direct' | 'remux' | 'transcode';
  videoCopy: boolean;
  audioCopy: boolean;
  audioIndex: number; // relative audio stream index
  targetHeight: number | null;
  videoBitrate: number | null;
  audioBitrate: number;
  audioChannels: number;
  tonemap: boolean;
  burnSubStream: number | null; // absolute stream index of image sub to burn in
  segmentType: 'ts' | 'fmp4';
  reason: string[];
}

export function plan(opts: {
  container: string;
  bitrate: number;
  video: VideoInfo | null;
  audio: AudioInfo[];
  device: DeviceProfile;
  quality: Quality;
  audioIndex: number | null;
  burnSubStream: number | null;
  /** The client could not play the direct file (web fallback) – remux or transcode instead. */
  noDirect?: boolean;
  /** The client could not play the remuxed stream either – full transcode to H.264 / AAC. */
  forceTranscode?: boolean;
}): EncodePlan {
  const { video, device, quality } = opts;
  const reason: string[] = [];
  const audioIndex = opts.audioIndex ?? Math.max(0, opts.audio.findIndex((a) => a.default));
  const a = opts.audio[audioIndex] ?? opts.audio[0];
  const vCodecs = device.videoCodecs.map((c) => c.toLowerCase());
  const aCodecs = device.audioCodecs.map((c) => c.toLowerCase());
  const containers = device.containers.map((c) => c.toLowerCase());

  const maxH = Math.min(quality.maxHeight ?? Infinity, device.maxHeight ?? Infinity);
  const tooTall = !!video && video.height > maxH + 8;
  const bitrateLimit = quality.videoBitrate ? (quality.videoBitrate + (quality.audioBitrate ?? 0)) * 1000 : Infinity;
  const tooFat = opts.bitrate > bitrateLimit * 1.15;
  const hdrProblem = !!video && video.hdr !== 'SDR' && !device.supportsHdr;
  const levelTooHigh = !!video && video.codec === 'h264' && !!device.maxH264Level && (video.level ?? 0) > device.maxH264Level;
  const videoOk = !!video && vCodecs.includes(video.codec) && !tooTall && !tooFat && !hdrProblem && opts.burnSubStream === null && !levelTooHigh
    && !(video.codec === 'h264' && video.bitDepth > 8 && device.name !== 'android' && device.name !== 'androidtv');
  if (video && !vCodecs.includes(video.codec)) reason.push(`videokodek ${video.codec} støttes ikke`);
  if (tooTall) reason.push(`oppløsning over ${maxH}p`);
  if (tooFat) reason.push('bitrate over valgt kvalitet');
  if (hdrProblem) reason.push('HDR → SDR');
  if (levelTooHigh) reason.push(`H.264-nivå ${(video!.level! / 10).toFixed(1)} støttes ikke`);
  if (opts.burnSubStream !== null) reason.push('brenner inn undertekst');

  const audioOk = !a || aCodecs.includes(a.codec);
  if (a && !audioOk) reason.push(`lydkodek ${a.codec} støttes ikke`);
  const containerOk = containers.includes(opts.container);
  if (!containerOk) reason.push(`container ${opts.container} støttes ikke`);
  const defaultAudio = !a || a.audioIndex === Math.max(0, opts.audio.findIndex((x) => x.default)) || opts.audio.length === 1;
  if (!defaultAudio) reason.push('annet lydspor valgt');

  const audioBitrate = quality.audioBitrate ?? 192;
  const base = {
    audioIndex,
    targetHeight: null as number | null,
    videoBitrate: null as number | null,
    audioBitrate,
    audioChannels: 2,
    tonemap: false,
    burnSubStream: opts.burnSubStream,
    reason,
  };

  const exact = !device.directPlay?.length || deviceCanDirectPlay(device, opts.container, video?.codec ?? null, a?.codec ?? null);
  if (videoOk && audioOk && containerOk && !exact) reason.push(`${opts.container} med ${[video?.codec, a?.codec].filter(Boolean).join('/')} støttes ikke`);
  const directOk = videoOk && audioOk && containerOk && defaultAudio && exact;
  if (directOk && (opts.noDirect || opts.forceTranscode)) reason.push('direkteavspilling feilet i klienten');
  if (opts.forceTranscode) reason.push('omkoder alt (forrige forsøk feilet i klienten)');
  if (directOk && !opts.noDirect && !opts.forceTranscode) {
    return { ...base, method: 'direct', videoCopy: true, audioCopy: true, segmentType: 'ts' };
  }
  if (videoOk && !opts.forceTranscode) {
    const audioCopy = !!a && audioOk && HLS_TS_AUDIO.has(a.codec) && quality.id === 'original';
    const segmentType = video!.codec === 'h264' ? 'ts' : 'fmp4';
    return { ...base, method: 'remux', videoCopy: true, audioCopy, segmentType, audioChannels: Math.min(a?.channels ?? 2, audioCopy ? 8 : 6) };
  }
  // Full transcode to H.264
  const srcH = video?.height ?? 720;
  const targetHeight = Math.min(srcH, Number.isFinite(maxH) ? maxH : srcH);
  let videoBitrate = quality.videoBitrate;
  if (!videoBitrate) {
    // "Original" but incompatible – pick a generous bitrate for the source resolution
    videoBitrate = targetHeight >= 2000 ? 20000 : targetHeight >= 1000 ? 10000 : targetHeight >= 700 ? 5000 : 2500;
  }
  return {
    ...base,
    method: 'transcode',
    videoCopy: false,
    audioCopy: false,
    targetHeight,
    videoBitrate,
    // Biblioteker › Avspilling › Innstillinger: «HDR-tonemapping» off = HDR is converted without tone mapping (flat colours)
    tonemap: hdrProblem && getSettings().hdrToneMapping !== false,
    // Hvor (grafikkort/prosessor) avgjøres i videoEncoderArgs ut fra «Maskinvare-» og «Programvare-tonemapping».
    segmentType: 'ts',
    audioChannels: 2,
  };
}

/**
 * Grafikkort-tonemappingen (Silo FFmpeg med CUDA/OpenCL) feilet i denne serverprosessen. Da bruker neste omkoding
 * prosessoren, så avspillingen ikke stopper hver gang. Nullstilles når serveren starter på nytt.
 */
let gpuToneMapBroken = false;
export const markGpuToneMapFailed = (): void => { gpuToneMapBroken = true; };
export const gpuToneMapFailed = (): boolean => gpuToneMapBroken;
/** Bare for tester. */
export const resetGpuToneMap = (): void => { gpuToneMapBroken = false; };

/** Tonemapping-metodene Silo-filtrene og de gamle filtrene begge kjenner. */
const toneMapAlg = (algorithm: string | undefined): string =>
  algorithm === 'reinhard' || algorithm === 'mobius' || algorithm === 'bt2390' ? algorithm : 'hable';

/** Felles valg for Silo-filtrene: kurve, ev. skalering i samme steg (w=-2 holder sideforholdet) og utdataformat. */
function siloOpts(algorithm: string | undefined, height: number | null, format?: string): string {
  const parts = [`tonemap=${toneMapAlg(algorithm)}`];
  if (height) parts.push('w=-2', `h=${height}`);
  parts.push('t=bt709', 'm=bt709', 'p=bt709', 'r=tv');
  if (format) parts.push(`format=${format}`);
  return parts.join(':');
}

export type ToneMapPath = 'gpu' | 'cpu' | null;

/**
 * Hvor HDR → SDR skal skje for denne omkodingen: på grafikkortet (Silo FFmpeg, NVIDIA via CUDA, Intel/AMD via OpenCL),
 * på prosessoren, eller ikke i det hele tatt. Følger bryterne «Maskinvare-tonemapping» og «Programvare-tonemapping».
 * Grafikkortet brukes bare når hele kjeden er på grafikkortet (maskinvarekoding på) og ingen bildeundertekst
 * brennes inn (overlay skjer i systemminnet).
 */
export function toneMapPath(p: EncodePlan): ToneMapPath {
  if (!p.tonemap) return null;
  const s = getSettings();
  const fullHw = s.hwAccel !== 'none' && s.hwEncoding !== false;
  const gpuFilter = s.hwAccel === 'nvenc' ? 'silo_tonemap_cuda' : s.hwAccel === 'vaapi' || s.hwAccel === 'qsv' ? 'silo_tonemap_opencl' : null;
  if (s.hdrToneMappingHw !== false && fullHw && gpuFilter && p.burnSubStream === null && !gpuToneMapBroken && hasTranscodeFilter(gpuFilter)) return 'gpu';
  if (s.hdrToneMappingSw !== false) return 'cpu';
  return null;
}

/** Builds the video encoder part of an ffmpeg command line according to the hw accel setting. */
export function videoEncoderArgs(p: EncodePlan, opts: { forceKeyframesAt?: number; segmentLength?: number }): { pre: string[]; filters: string[]; enc: string[]; toneMap: ToneMapPath } {
  const s = getSettings();
  const pre: string[] = [];
  const filters: string[] = [];
  const enc: string[] = [];
  const kbps = p.videoBitrate ?? 5000;
  const toneMap = toneMapPath(p);
  // Silo FFmpeg tonemapper og skalerer i samme steg; da trengs ikke et eget scale-filter.
  const fused = toneMap === 'gpu' || (toneMap === 'cpu' && hasTranscodeFilter('silo_tonemap'));
  const scale = p.targetHeight && !fused ? `scale=-2:${p.targetHeight}` : null;
  if (toneMap === 'cpu') filters.push(...toneMapFilters(s.toneMapAlgorithm, p.targetHeight));
  const kf = opts.segmentLength
    ? ['-force_key_frames:0', `expr:gte(t,n_forced*${opts.segmentLength})`]
    : [];
  // Real-time HLS (segmentLength set) uses «Transkoderkvalitet»; downloads use the background preset.
  const x264 = x264For(s.transcodeQuality ?? 'auto');
  const preset = opts.segmentLength ? x264.preset : s.backgroundPreset || 'veryfast';
  // «Maskinvarekoding» off: decode on the GPU, encode with libx264 (frames are copied back to system memory automatically).
  const accel = s.hwAccel !== 'none' && s.hwEncoding === false ? 'decodeOnly' : s.hwAccel;
  if (accel === 'decodeOnly') {
    if (s.hwAccel === 'vaapi') pre.push('-hwaccel', 'vaapi', '-hwaccel_device', s.vaapiDevice);
    else if (s.hwAccel === 'qsv') pre.push('-hwaccel', 'qsv');
    else if (s.hwAccel === 'nvenc') pre.push('-hwaccel', 'cuda');
    else if (s.hwAccel === 'videotoolbox') pre.push('-hwaccel', 'videotoolbox');
  }
  if (toneMap === 'gpu') {
    // Hele kjeden på grafikkortet: dekoding, tonemapping + skalering (Silo) og koding. Rammene forlater aldri GPU-minnet.
    const tm = siloOpts(s.toneMapAlgorithm, p.targetHeight);
    if (accel === 'nvenc') {
      pre.push('-init_hw_device', 'cuda=cu:0', '-filter_hw_device', 'cu', '-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda');
      filters.push(`silo_tonemap_cuda=${tm}`);
      enc.push('-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', ...(opts.segmentLength ? ['-forced-idr', '1'] : []));
    } else if (accel === 'qsv') {
      pre.push('-init_hw_device', `vaapi=va:${s.vaapiDevice}`, '-init_hw_device', 'qsv=qs@va', '-init_hw_device', 'opencl=ocl@va',
        '-hwaccel', 'qsv', '-hwaccel_output_format', 'qsv', '-filter_hw_device', 'ocl');
      filters.push('hwmap=derive_device=opencl', `silo_tonemap_opencl=${tm}`, 'hwmap=derive_device=qsv:reverse=1:extra_hw_frames=16');
      enc.push('-c:v', 'h264_qsv', '-preset', 'veryfast');
    } else {
      pre.push('-init_hw_device', `vaapi=va:${s.vaapiDevice}`, '-init_hw_device', 'opencl=ocl@va',
        '-hwaccel', 'vaapi', '-hwaccel_device', 'va', '-hwaccel_output_format', 'vaapi', '-filter_hw_device', 'ocl');
      filters.push('hwmap=derive_device=opencl', `silo_tonemap_opencl=${tm}`, 'hwmap=derive_device=vaapi:reverse=1');
      enc.push('-c:v', 'h264_vaapi');
    }
    enc.push('-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.4)}k`, '-bufsize', `${kbps * 2}k`, ...kf);
    return { pre, filters, enc, toneMap };
  }
  switch (accel === 'decodeOnly' ? 'none' : accel) {
    case 'nvenc':
      if (scale) filters.push(scale);
      filters.push('format=yuv420p');
      enc.push('-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', ...(opts.segmentLength ? ['-forced-idr', '1'] : []));
      break;
    case 'qsv':
      if (scale) filters.push(scale);
      filters.push('format=nv12');
      enc.push('-c:v', 'h264_qsv', '-preset', 'veryfast');
      break;
    case 'vaapi':
      pre.push('-vaapi_device', s.vaapiDevice);
      if (scale) filters.push(scale);
      filters.push('format=nv12', 'hwupload');
      enc.push('-c:v', 'h264_vaapi');
      break;
    case 'videotoolbox':
      if (scale) filters.push(scale);
      filters.push('format=yuv420p');
      enc.push('-c:v', 'h264_videotoolbox', '-realtime', '1');
      break;
    default:
      if (scale) filters.push(scale);
      filters.push('format=yuv420p');
      enc.push('-c:v', 'libx264', '-preset', preset, '-profile:v', 'high', '-level:v', '4.1', '-crf', String(x264.crf));
      if (s.transcodeThreads > 0) enc.push('-threads', String(s.transcodeThreads));
  }
  enc.push('-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.4)}k`, '-bufsize', `${kbps * 2}k`, ...kf);
  return { pre, filters, enc, toneMap };
}

export function audioEncoderArgs(p: EncodePlan): string[] {
  if (p.audioCopy) return ['-c:a', 'copy'];
  return ['-c:a', 'aac', '-b:a', `${p.audioBitrate}k`, '-ac', String(p.audioChannels)];
}

/**
 * HDR → SDR på prosessoren. Med Silo FFmpeg (Docker-imaget) gjøres tonemapping og skalering i ett steg med
 * `silo_tonemap` (SIMD, bedre fargeomfang). Ellers: bt2390 med jellyfin-ffmpegs tonemapx, eller zscale + tonemap.
 */
export function toneMapFilters(algorithm: string | undefined, height: number | null = null): string[] {
  if (hasTranscodeFilter('silo_tonemap')) return [`silo_tonemap=${siloOpts(algorithm, height, 'yuv420p')}`];
  if (algorithm === 'bt2390' && hasTranscodeFilter('tonemapx')) return ['tonemapx=tonemap=bt2390:desat=0:peak=100:t=bt709:m=bt709:p=bt709:format=yuv420p'];
  const alg = algorithm === 'reinhard' || algorithm === 'mobius' ? algorithm : 'hable';
  return ['zscale=t=linear:npl=100', 'format=gbrpf32le', 'zscale=p=bt709', `tonemap=tonemap=${alg}:desat=0`, 'zscale=t=bt709:m=bt709:r=tv', 'format=yuv420p'];
}
