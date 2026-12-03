/**
 * «Medieinfo» (GET /api/items/:id/mediainfo, docs/API.md «Medieinfo»): alt vi vet om filene til en film eller episode –
 * filen, sammendraget, videospor, lydspor og undertekster. Serier og sesonger gir en liste over episodene i stedet.
 *
 * Felles typer og rene hjelpere for begge motorene. Den innebygde motoren bygger svaret fra media_sources og subtitles
 * (det ffprobe fant ved skanningen); Jellyfin-motoren fra MediaSources[].MediaStreams (engine/jellyfin/mediaInfo.ts).
 * Felt vi ikke kjenner er null.
 */
import { all, get, json } from './db.js';
import { getSettings } from './settings.js';
import { labelSources, resolutionLabel } from './util/edition.js';
import { langName, normalizeLang } from './util/lang.js';
import type { AudioInfo, VideoInfo } from './library/probe.js';
import type { MediaSourceRow, SubtitleRow } from './items.js';
import type { ItemRow } from './metadata/matcher.js';

export interface MediaInfoVideo {
  index: number | null;
  /** «1080p (H.264)» */
  displayTitle: string;
  codec: string | null;
  title: string | null;
  bitrate: number | null;
  bitDepth: number | null;
  chromaLocation: string | null;
  /** «4:2:0» (fra pikselformatet) */
  chromaSubsampling: string | null;
  codedWidth: number | null;
  codedHeight: number | null;
  colorPrimaries: string | null;
  colorRange: string | null;
  colorSpace: string | null;
  colorTransfer: string | null;
  /** Bilder per sekund, f.eks. 23.976 */
  frameRate: number | null;
  width: number | null;
  height: number | null;
  /** «4.1» (H.264) / «5.1» (HEVC) */
  level: string | null;
  profile: string | null;
  refFrames: number | null;
  scanType: 'progressive' | 'interlaced' | null;
  /** «SDR», «HDR10», «HDR10+», «HLG», «Dolby Vision», «Dolby Vision / HDR10» … */
  hdr: string | null;
  pixelFormat: string | null;
  /** Bildeforholdet slik filen oppgir det, f.eks. «16:9» */
  aspectRatio: string | null;
  default: boolean;
}

export interface MediaInfoAudio {
  index: number | null;
  /** «Engelsk (EAC3 5.1)» */
  displayTitle: string;
  codec: string | null;
  title: string | null;
  channels: number | null;
  /** «5.1», «stereo», «5.1(side)» */
  channelLayout: string | null;
  bitrate: number | null;
  bitDepth: number | null;
  /** Språknavnet på norsk («Engelsk»), null når ukjent */
  language: string | null;
  /** ISO 639-2-koden («eng») */
  languageCode: string | null;
  profile: string | null;
  sampleRate: number | null;
  default: boolean;
  forced: boolean;
}

export interface MediaInfoSubtitle {
  index: number | null;
  /** «Norsk (SRT · SDH)» */
  displayTitle: string;
  codec: string | null;
  /** srt, ass, pgs, vobsub … */
  format: string | null;
  title: string | null;
  language: string | null;
  languageCode: string | null;
  hearingImpaired: boolean;
  forced: boolean;
  default: boolean;
  external: boolean;
  textBased: boolean;
  /** embedded | external | downloaded | uploaded */
  source: string;
  /** Hvor den ble lastet ned fra (f.eks. opensubtitles), når Skjold vet det */
  provider: string | null;
  /** Stien til en ekstern undertekstfil */
  path: string | null;
}

export interface MediaInfoFile {
  id: string;
  /** Navnet på utgaven (samme som `MediaSource.name`) */
  name: string | null;
  edition: string | null;
  path: string;
  fileName: string;
  size: number | null;
  container: string | null;
  /** Sekunder */
  duration: number | null;
  /** Bit/s for hele filen */
  bitrate: number | null;
  width: number | null;
  height: number | null;
  /** Bildeforhold som tall, f.eks. 1.78 eller 2.39 */
  aspectRatio: number | null;
  /** «4K», «1080p», «720p» … */
  videoResolution: string | null;
  /** «24p», «25p», «50i» */
  videoFrameRate: string | null;
  videoCodec: string | null;
  videoProfile: string | null;
  audioCodec: string | null;
  /** «5.1», «stereo» */
  audioChannels: string | null;
  audioProfile: string | null;
  video: MediaInfoVideo[];
  audio: MediaInfoAudio[];
  subtitles: MediaInfoSubtitle[];
}

export interface MediaInfoEpisode {
  id: string;
  title: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  fileCount: number;
  /** Byte, summen av filene */
  size: number | null;
  videoResolution: string | null;
}

export interface MediaInfo {
  id: string;
  type: 'movie' | 'show' | 'season' | 'episode' | 'other';
  title: string;
  showTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  /** Én per fil/utgave (filmer, episoder, ekstramateriale); tom for serier og sesonger */
  files: MediaInfoFile[];
  /** Serier og sesonger: episodene (med lenke til hver episodes medieinfo); ellers null */
  episodes: MediaInfoEpisode[] | null;
  /** Administrator og «Tillat sletting av media» er på: «Slett filer» (DELETE /api/admin/items/:id/media) */
  canDelete: boolean;
}

// ---------- Rene hjelpere ----------

const CODEC_NAME: Record<string, string> = {
  hevc: 'HEVC', h265: 'HEVC', h264: 'H.264', avc: 'H.264', av1: 'AV1', vp9: 'VP9', vp8: 'VP8', mpeg2video: 'MPEG-2', mpeg4: 'MPEG-4', vc1: 'VC-1',
};
export const videoCodecName = (c: string | null | undefined) => (c ? CODEC_NAME[c.toLowerCase()] ?? c.toUpperCase() : null);

export const isBlank = (v: unknown) => v == null || v === '' || (typeof v === 'string' && /^(unknown|und|n\/a)$/i.test(v));
export const str = (v: unknown): string | null => (isBlank(v) ? null : String(v));
export const num = (v: unknown): number | null => (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

export const fileNameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** «4:2:0» ut fra pikselformatet (yuv420p10le, nv12, p010 …). */
export function chromaSubsampling(pixFmt: string | null | undefined): string | null {
  const p = String(pixFmt ?? '').toLowerCase();
  if (!p) return null;
  if (/444/.test(p)) return '4:4:4';
  if (/422|yuyv|uyvy/.test(p)) return '4:2:2';
  if (/420|nv12|nv21|p010|p016/.test(p)) return '4:2:0';
  if (/411/.test(p)) return '4:1:1';
  if (/^gray/.test(p)) return '4:0:0';
  return null;
}

/** Nivået som tekst: H.264 41 → «4.1», HEVC 153 → «5.1» (HEVC-nivå × 30). */
export function levelLabel(codec: string | null | undefined, level: unknown): string | null {
  const n = Number(level);
  if (!Number.isFinite(n) || n <= 0) return null;
  const c = String(codec ?? '').toLowerCase();
  if (c === 'hevc' || c === 'h265') {
    const l = Math.round((n / 30) * 10) / 10;
    return String(l);
  }
  if (c === 'h264' || c === 'avc') return n >= 10 ? (n / 10).toFixed(1).replace(/\.0$/, '') : String(n);
  return String(n);
}

/** «24p» / «50i» – avrundet bildefrekvens og skanning. */
export function frameRateLabel(fps: number | null, interlaced: boolean | null): string | null {
  if (!fps) return null;
  return `${Math.round(fps)}${interlaced ? 'i' : 'p'}`;
}

/** «5.1», «7.1», «stereo», «mono» ut fra antall kanaler. */
export function channelsLabel(channels: number | null | undefined): string | null {
  if (!channels) return null;
  if (channels === 1) return 'mono';
  if (channels === 2) return 'stereo';
  if (channels === 3) return '2.1';
  if (channels === 6) return '5.1';
  if (channels === 7) return '6.1';
  if (channels === 8) return '7.1';
  return `${channels} kanaler`;
}

/** Bildeforholdet som tall: «16:9» → 1.78, «2.40:1» → 2.4, ellers bredde / høyde. */
export function aspectNumber(dar: string | null | undefined, width: number | null, height: number | null): number | null {
  const m = /^\s*([\d.]+)\s*:\s*([\d.]+)\s*$/.exec(String(dar ?? ''));
  if (m && Number(m[1]) > 0 && Number(m[2]) > 0) return Math.round((Number(m[1]) / Number(m[2])) * 100) / 100;
  if (width && height) return Math.round((width / height) * 100) / 100;
  return null;
}

const HDR_TYPE: Record<string, string> = {
  SDR: 'SDR', HDR: 'HDR', HDR10: 'HDR10', HDR10Plus: 'HDR10+', HLG: 'HLG', DV: 'Dolby Vision',
  DOVI: 'Dolby Vision', DOVIWithHDR10: 'Dolby Vision / HDR10', DOVIWithHLG: 'Dolby Vision / HLG', DOVIWithSDR: 'Dolby Vision / SDR',
  DOVIWithHDR10Plus: 'Dolby Vision / HDR10+', DOVIWithEL: 'Dolby Vision (EL)', DOVIWithELHDR10Plus: 'Dolby Vision (EL) / HDR10+',
  DOVIInvalid: 'Dolby Vision (ugyldig)',
};
export const hdrLabel = (t: string | null | undefined) => (t ? HDR_TYPE[t] ?? t : null);

/** «1080p (H.264)» / «4K (HEVC Main 10 HDR10)» */
export function videoDisplayTitle(v: { codec: string | null; width: number | null; height: number | null; hdr: string | null }): string {
  const res = resolutionLabel({ width: v.width ?? 0, height: v.height ?? 0 });
  const extra = [videoCodecName(v.codec), v.hdr && v.hdr !== 'SDR' ? v.hdr : null].filter(Boolean).join(' ');
  return res ? (extra ? `${res} (${extra})` : res) : extra || 'Video';
}

/** «Engelsk (EAC3 5.1)» */
export function audioDisplayTitle(a: { codec: string | null; languageCode: string | null; channelLayout: string | null; channels: number | null }): string {
  const lang = a.languageCode ? langName(a.languageCode) : 'Ukjent språk';
  const extra = [a.codec?.toUpperCase(), channelsLabel(a.channels) ?? a.channelLayout].filter(Boolean).join(' ');
  return extra ? `${lang} (${extra})` : lang;
}

/** «Norsk (SRT · SDH · tvunget)» */
export function subtitleDisplayTitle(s: { format: string | null; languageCode: string | null; hearingImpaired: boolean; forced: boolean }): string {
  const lang = s.languageCode ? langName(s.languageCode) : 'Ukjent språk';
  const extra = [s.format?.toUpperCase(), s.hearingImpaired ? 'SDH' : null, s.forced ? 'tvunget' : null].filter(Boolean).join(' · ');
  return extra ? `${lang} (${extra})` : lang;
}

/** Språkkoden normalisert (ISO 639-2/B), ellers det filen oppgir (uten «und»). */
export function languageCodeOf(raw: unknown): string | null {
  const s = str(raw);
  if (!s) return null;
  return normalizeLang(s) ?? (/^(und|unk|mis|zxx)$/i.test(s) ? null : s.toLowerCase());
}
export const languageNameOf = (code: string | null) => (code ? langName(code) : null);

/** Sammendraget («Media») ut fra første videospor og standard lydspor. */
export function summarize(file: Omit<MediaInfoFile, 'width' | 'height' | 'aspectRatio' | 'videoResolution' | 'videoFrameRate' | 'videoCodec' | 'videoProfile' | 'audioCodec' | 'audioChannels' | 'audioProfile'>): MediaInfoFile {
  const v = file.video[0];
  const a = file.audio.find((x) => x.default) ?? file.audio[0];
  const width = v?.width ?? null;
  const height = v?.height ?? null;
  return {
    ...file,
    width,
    height,
    aspectRatio: v ? aspectNumber(v.aspectRatio, width, height) : null,
    videoResolution: v ? resolutionLabel({ width: width ?? 0, height: height ?? 0 }) : null,
    videoFrameRate: v ? frameRateLabel(v.frameRate, v.scanType === 'interlaced') : null,
    videoCodec: v?.codec ?? null,
    videoProfile: v?.profile ?? null,
    audioCodec: a?.codec ?? null,
    audioChannels: a ? channelsLabel(a.channels) ?? a.channelLayout : null,
    audioProfile: a?.profile ?? null,
  };
}

export const canDeleteMedia = (user: { isAdmin: boolean } | null | undefined) => !!user?.isAdmin && !!getSettings().allowMediaDeletion;

// ---------- Den innebygde motoren ----------

const SUB_FORMAT_BUILTIN: Record<string, string> = { subrip: 'srt', webvtt: 'vtt', hdmv_pgs_subtitle: 'pgs', dvd_subtitle: 'vobsub', dvb_subtitle: 'dvb' };

function builtinVideo(v: VideoInfo): MediaInfoVideo {
  const hdr = hdrLabel(v.hdr);
  return {
    index: v.index ?? null,
    displayTitle: videoDisplayTitle({ codec: v.codec, width: v.width, height: v.height, hdr }),
    codec: v.codec || null,
    title: null,
    bitrate: num(v.bitrate),
    bitDepth: num(v.bitDepth),
    chromaLocation: str(v.chromaLocation),
    chromaSubsampling: chromaSubsampling(v.pixFmt),
    codedWidth: num(v.codedWidth),
    codedHeight: num(v.codedHeight),
    colorPrimaries: str(v.colorPrimaries),
    colorRange: str(v.colorRange),
    colorSpace: str(v.colorSpace),
    colorTransfer: str(v.colorTransfer),
    frameRate: num(v.fps),
    width: num(v.width),
    height: num(v.height),
    level: levelLabel(v.codec, v.level),
    profile: str(v.profile),
    refFrames: num(v.refFrames),
    scanType: v.interlaced == null ? null : v.interlaced ? 'interlaced' : 'progressive',
    hdr,
    pixelFormat: str(v.pixFmt),
    aspectRatio: str(v.aspectRatio),
    default: true,
  };
}

function builtinAudio(a: AudioInfo): MediaInfoAudio {
  const languageCode = languageCodeOf(a.language);
  const channelLayout = str(a.channelLayout) ?? channelsLabel(a.channels);
  return {
    index: a.index ?? null,
    displayTitle: audioDisplayTitle({ codec: a.codec, languageCode, channelLayout, channels: a.channels }),
    codec: str(a.codec),
    title: str(a.title),
    channels: num(a.channels),
    channelLayout,
    bitrate: num(a.bitrate),
    bitDepth: num(a.bitDepth),
    language: languageNameOf(languageCode),
    languageCode,
    profile: str(a.profile),
    sampleRate: num(a.sampleRate),
    default: !!a.default,
    forced: !!a.forced,
  };
}

const TEXT_SUBS = new Set(['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'mov_text', 'text', 'smi', 'sub', 'microdvd', 'subviewer', 'ttml']);

function builtinSubtitle(s: SubtitleRow): MediaInfoSubtitle {
  const languageCode = languageCodeOf(s.language);
  const codec = str(s.format);
  const format = codec ? SUB_FORMAT_BUILTIN[codec.toLowerCase()] ?? codec.toLowerCase() : null;
  const hearingImpaired = !!s.hearing_impaired;
  const forced = !!s.forced;
  return {
    index: s.stream_index,
    displayTitle: subtitleDisplayTitle({ format, languageCode, hearingImpaired, forced }),
    codec,
    format,
    title: str(s.title),
    language: languageNameOf(languageCode),
    languageCode,
    hearingImpaired,
    forced,
    default: !!s.is_default,
    external: s.source !== 'embedded',
    textBased: !!codec && TEXT_SUBS.has(codec.toLowerCase()),
    source: s.source,
    provider: str(s.provider),
    path: s.source === 'embedded' ? null : s.path,
  };
}

export function builtinFiles(item: Pick<ItemRow, 'id' | 'title'>): MediaInfoFile[] {
  const rows = all<MediaSourceRow>('SELECT * FROM media_sources WHERE item_id = ? ORDER BY size DESC', item.id);
  const labelled = labelSources(
    rows.map((r) => ({ row: r, path: r.path, video: json<VideoInfo | null>(r.video, null) })),
    { title: item.title },
  );
  return labelled.map(({ row, name, edition, video }) => {
    const subs = all<SubtitleRow>(
      'SELECT * FROM subtitles WHERE item_id = ? AND (media_source_id IS NULL OR media_source_id = ?) ORDER BY source = \'embedded\' DESC, stream_index, language',
      item.id, row.id,
    );
    return summarize({
      id: row.id,
      name,
      edition,
      path: row.path,
      fileName: fileNameOf(row.path),
      size: num(row.size),
      container: str(row.container),
      duration: num(row.duration),
      bitrate: num(row.bitrate),
      video: video ? [builtinVideo(video)] : [],
      audio: json<AudioInfo[]>(row.audio, []).map(builtinAudio),
      subtitles: subs.map(builtinSubtitle),
    });
  });
}

export function builtinEpisodes(item: Pick<ItemRow, 'id' | 'type'>): MediaInfoEpisode[] {
  const col = item.type === 'show' ? 'show_id' : 'season_id';
  const rows = all<{ id: string; title: string; season_number: number | null; episode_number: number | null; files: number; size: number | null; video: string | null }>(
    `SELECT e.id, e.title, e.season_number, e.episode_number,
            (SELECT COUNT(*) FROM media_sources ms WHERE ms.item_id = e.id) AS files,
            (SELECT SUM(ms.size) FROM media_sources ms WHERE ms.item_id = e.id) AS size,
            (SELECT ms.video FROM media_sources ms WHERE ms.item_id = e.id ORDER BY ms.size DESC LIMIT 1) AS video
       FROM items e WHERE e.type = 'episode' AND e.${col} = ?
      ORDER BY CASE WHEN e.season_number = 0 THEN 9999 ELSE e.season_number END, e.episode_number`,
    item.id,
  );
  return rows.map((r) => {
    const v = json<VideoInfo | null>(r.video, null);
    return {
      id: r.id,
      title: r.title,
      seasonNumber: r.season_number,
      episodeNumber: r.episode_number,
      fileCount: r.files,
      size: num(r.size),
      videoResolution: v ? resolutionLabel(v) : null,
    };
  });
}

/** Svaret for den innebygde motoren. */
export function builtinMediaInfo(item: ItemRow, user: { isAdmin: boolean }): MediaInfo {
  const isGroup = item.type === 'show' || item.type === 'season';
  const show = item.show_id ? get<{ title: string }>('SELECT title FROM items WHERE id = ?', item.show_id) : null;
  return {
    id: item.id,
    type: (['movie', 'show', 'season', 'episode'] as const).includes(item.type as any) ? (item.type as MediaInfo['type']) : 'other',
    title: item.title,
    showTitle: show?.title ?? null,
    seasonNumber: item.season_number ?? null,
    episodeNumber: item.episode_number ?? null,
    files: isGroup ? [] : builtinFiles(item),
    episodes: isGroup ? builtinEpisodes(item) : null,
    canDelete: canDeleteMedia(user),
  };
}
