/**
 * «Medieinfo» med Jellyfin som motor: GET /api/items/:id/mediainfo ut fra MediaSources[].MediaStreams
 * (feltnavnene i Jellyfin 10.10/10.11: Codec, Profile, Level, BitDepth, BitRate, PixelFormat, ColorPrimaries, ColorSpace,
 * ColorTransfer, ColorRange, RefFrames, IsInterlaced, AspectRatio, RealFrameRate/AverageFrameRate, VideoRangeType,
 * ChannelLayout, Channels, SampleRate, Language, Title, IsDefault, IsForced, IsHearingImpaired, IsExternal, Path, Index).
 * Jellyfin oppgir ikke chroma location eller kodet bredde/høyde – de er null. Typer og hjelpere i ../../mediaInfo.ts.
 */
import type { FastifyRequest } from 'fastify';
import { on } from '../router.js';
import {
  audioDisplayTitle, canDeleteMedia, channelsLabel, chromaSubsampling, fileNameOf, hdrLabel, languageCodeOf, languageNameOf, levelLabel, num, str,
  subtitleDisplayTitle, summarize, videoDisplayTitle,
  type MediaInfo, type MediaInfoAudio, type MediaInfoEpisode, type MediaInfoFile, type MediaInfoSubtitle, type MediaInfoVideo,
} from '../../mediaInfo.js';
import { resolutionLabel } from '../../util/edition.js';
import { seconds } from './client.js';
import { episodesOf, getDto, isExtraDto } from './items.js';
import { LIST_FIELDS, SUB_FORMAT, TYPE_FROM_JF, containerOf, mediaSources, subtitleTracks, type Dto } from './map.js';
import './store.js';

const fps3 = (v: unknown) => {
  const n = num(v);
  return n ? Math.round(n * 1000) / 1000 : null;
};

export function jfVideo(s: Dto): MediaInfoVideo {
  const codec = str(s.Codec)?.toLowerCase() ?? null;
  const hdr = hdrLabel(str(s.VideoRangeType) ?? str(s.VideoRange));
  const width = num(s.Width);
  const height = num(s.Height);
  return {
    index: typeof s.Index === 'number' ? s.Index : null,
    displayTitle: videoDisplayTitle({ codec, width, height, hdr }),
    codec,
    title: str(s.Title),
    bitrate: num(s.BitRate),
    bitDepth: num(s.BitDepth),
    chromaLocation: str(s.ChromaLocation),
    chromaSubsampling: chromaSubsampling(s.PixelFormat),
    codedWidth: num(s.CodedWidth),
    codedHeight: num(s.CodedHeight),
    colorPrimaries: str(s.ColorPrimaries),
    colorRange: str(s.ColorRange),
    colorSpace: str(s.ColorSpace),
    colorTransfer: str(s.ColorTransfer),
    frameRate: fps3(s.ReferenceFrameRate) ?? fps3(s.RealFrameRate) ?? fps3(s.AverageFrameRate),
    width,
    height,
    level: levelLabel(codec, s.Level),
    profile: str(s.Profile),
    refFrames: num(s.RefFrames),
    scanType: typeof s.IsInterlaced === 'boolean' ? (s.IsInterlaced ? 'interlaced' : 'progressive') : null,
    hdr,
    pixelFormat: str(s.PixelFormat),
    aspectRatio: str(s.AspectRatio),
    default: s.IsDefault !== false,
  };
}

export function jfAudio(s: Dto): MediaInfoAudio {
  const codec = str(s.Codec)?.toLowerCase() ?? null;
  const languageCode = languageCodeOf(s.Language);
  const channels = num(s.Channels);
  const channelLayout = str(s.ChannelLayout) ?? channelsLabel(channels);
  return {
    index: typeof s.Index === 'number' ? s.Index : null,
    displayTitle: audioDisplayTitle({ codec, languageCode, channelLayout, channels }),
    codec,
    title: str(s.Title),
    channels,
    channelLayout,
    bitrate: num(s.BitRate),
    bitDepth: num(s.BitDepth),
    language: languageNameOf(languageCode),
    languageCode,
    profile: str(s.Profile),
    sampleRate: num(s.SampleRate),
    default: !!s.IsDefault,
    forced: !!s.IsForced,
  };
}

export function jfFile(itemId: string, ms: Dto, label: { name: string | null; edition: string | null }): MediaInfoFile {
  const streams: Dto[] = (ms.MediaStreams ?? []).slice().sort((a: Dto, b: Dto) => (a.Index ?? 0) - (b.Index ?? 0));
  // Skjolds egne opplysninger om undertekstene (lastet ned / lastet opp, rettet språk og tittel) – samme som spilleren ser
  const skjold = new Map(subtitleTracks(itemId, ms).map((t) => [t.streamIndex, t]));
  const subtitles: MediaInfoSubtitle[] = streams
    .filter((s) => s.Type === 'Subtitle')
    .map((s) => {
      const st = skjold.get(s.Index);
      const codec = str(s.Codec)?.toLowerCase() ?? null;
      const format = codec ? SUB_FORMAT[codec] ?? codec : null;
      const languageCode = languageCodeOf(st?.language ?? s.Language);
      const hearingImpaired = !!s.IsHearingImpaired;
      const forced = st ? st.forced : !!s.IsForced;
      return {
        index: typeof s.Index === 'number' ? s.Index : null,
        displayTitle: subtitleDisplayTitle({ format, languageCode, hearingImpaired, forced }),
        codec,
        format,
        title: st?.title ?? str(s.Title),
        language: languageNameOf(languageCode),
        languageCode,
        hearingImpaired,
        forced,
        default: !!s.IsDefault,
        external: !!s.IsExternal,
        textBased: !!s.IsTextSubtitleStream,
        source: st?.source ?? (s.IsExternal ? 'external' : 'embedded'),
        provider: null,
        path: s.IsExternal ? str(s.Path) : null,
      };
    });
  const path = String(ms.Path ?? '');
  return summarize({
    id: String(ms.Id),
    name: label.name,
    edition: label.edition,
    path,
    fileName: fileNameOf(path),
    size: num(ms.Size),
    container: containerOf(ms.Container) || null,
    duration: num(seconds(ms.RunTimeTicks)),
    bitrate: num(ms.Bitrate),
    video: streams.filter((s) => s.Type === 'Video' && !/^(mjpeg|png|bmp)$/i.test(String(s.Codec ?? ''))).map(jfVideo),
    audio: streams.filter((s) => s.Type === 'Audio').map(jfAudio),
    subtitles,
  });
}

export function jfEpisode(d: Dto): MediaInfoEpisode {
  const list: Dto[] = d.MediaSources ?? [];
  const v = (d.MediaStreams ?? list[0]?.MediaStreams ?? []).find((s: Dto) => s.Type === 'Video');
  const size = list.reduce((sum, ms) => sum + (Number(ms.Size) || 0), 0);
  return {
    id: d.Id,
    title: d.Name ?? '',
    seasonNumber: d.ParentIndexNumber ?? null,
    episodeNumber: d.IndexNumber ?? null,
    fileCount: list.length || (d.Path && d.LocationType !== 'Virtual' ? 1 : 0),
    size: size || null,
    videoResolution: v ? resolutionLabel({ width: v.Width ?? 0, height: v.Height ?? 0 }) : null,
  };
}

export async function engineMediaInfo(req: FastifyRequest, id: string): Promise<MediaInfo> {
  const d = await getDto(req.user.id, id, { fields: ['MediaSources', 'MediaStreams', 'Path'] });
  const type = TYPE_FROM_JF[d.Type];
  const isGroup = d.Type === 'Series' || d.Type === 'Season';
  const playable = d.Type === 'Movie' || d.Type === 'Episode' || isExtraDto(d);
  let episodes: MediaInfoEpisode[] | null = null;
  if (isGroup) {
    const seriesId = d.Type === 'Series' ? d.Id : d.SeriesId;
    const fields = [...LIST_FIELDS, 'MediaSources'];
    const eps = seriesId
      ? await episodesOf(req.user.id, seriesId, { ...(d.Type === 'Season' ? { seasonId: d.Id } : {}), fields }).catch(() => [] as Dto[])
      : [];
    episodes = eps.filter((e) => e.Type === 'Episode').map(jfEpisode);
  }
  const labels = playable ? mediaSources(d.Id, d.Name, d.MediaSources) : [];
  return {
    id: d.Id,
    type: type ?? 'other',
    title: d.Name ?? '',
    showTitle: d.SeriesName ?? null,
    seasonNumber: d.Type === 'Season' ? d.IndexNumber ?? null : d.ParentIndexNumber ?? null,
    episodeNumber: d.Type === 'Episode' ? d.IndexNumber ?? null : null,
    files: playable ? (d.MediaSources ?? []).map((ms: Dto, i: number) => jfFile(d.Id, ms, { name: labels[i]?.name ?? null, edition: labels[i]?.edition ?? null })) : [],
    episodes,
    canDelete: canDeleteMedia(req.user),
  };
}

export function registerMediaInfo() {
  on('GET', '/api/items/:id/mediainfo', async (req, _r, p) => engineMediaInfo(req, p.id!));
}
