// Direkte-TV (docs/DIREKTE-TV.md, API i docs/API.md § Direkte-TV)
import { request } from './client';
import type { DeviceProfile, QualityId } from './types';

export interface LiveProgram {
  id: string;
  channelId: string;
  title: string;
  episodeTitle: string | null;
  overview: string | null;
  start: string;
  end: string;
  genres: string[];
  isNews: boolean;
  isKids: boolean;
  isSports: boolean;
  isMovie: boolean;
  isSeries: boolean;
  isLive: boolean;
  isRepeat: boolean;
  isPremiere: boolean;
  /** Kanalen har ingen tablå – «<kanal> – direkte» */
  placeholder: boolean;
  seasonNumber: number | null;
  episodeNumber: number | null;
  officialRating: string | null;
  imageUrl: string | null;
  /** Opptak: «program» (denne sendingen tas opp) eller «series» (serien tas opp) */
  recording?: 'program' | 'series' | null;
  /** Sendingen tas opp akkurat nå (pulserende prikk) */
  recordingNow?: boolean;
}

export interface LiveChannel {
  id: string;
  number: number | null;
  name: string;
  /** Kanalens egen logo (Skjolds bildeproxy) – null: vis tekstmerket på kanalfargen */
  logoUrl: string | null;
  /** Bakgrunnen logoen vises på (lys brikke, kanalfargen eller logoens egen bakgrunn) */
  logoBackground?: string | null;
  color: string | null;
  skjoldId: string | null;
  presetId: string | null;
  geo: string | null;
  geoLabel: string | null;
  kids: boolean;
  now?: LiveProgram | null;
  next?: LiveProgram | null;
}

export interface LiveGuide {
  from: string;
  to: string;
  channels: LiveChannel[];
  programs: LiveProgram[];
}

/** Direkte avspilling via Skjold: kringkasterens HLS gjennom Skjold-serveren, uten Jellyfin-omkoding (H.264 + AAC). */
export interface LiveDirectPlay {
  url: string;
  codecs: string[];
  variants: number;
  resolution: string | null;
  encryption: string | null;
}

export interface LivePlayback {
  /** null ved direkte avspilling (ingen Jellyfin-økt å stoppe) */
  sessionId: string | null;
  channelId: string;
  live: true;
  /** direct = via Skjold uten omkoding; remux/transcode = Jellyfin */
  method: 'direct' | 'remux' | 'transcode';
  url: string;
  isHls: true;
  quality: QualityId;
  transcodeReasons: string[];
  directPlay?: LiveDirectPlay | null;
}

// ---- opptak (DVR, docs/DIREKTE-TV.md § Opptak)
/** Opptakskvalitet: «Beste tilgjengelige», 1080p, 720p, 540p, «Spar plass» (laveste) */
export type RecQuality = 'best' | '1080p' | '720p' | '540p' | 'low';
export const REC_QUALITIES: { id: RecQuality; label: string; short: string }[] = [
  { id: 'best', label: 'Beste tilgjengelige', short: 'Beste' },
  { id: '1080p', label: '1080p', short: '1080p' },
  { id: '720p', label: '720p', short: '720p' },
  { id: '540p', label: '540p', short: '540p' },
  { id: 'low', label: 'Spar plass', short: 'Spar plass' },
];
export const qualityShort = (q: RecQuality) => REC_QUALITIES.find((x) => x.id === q)?.short ?? q;
/** Komprimering etter opptaket: Av (kopi), Liten (≈ 840 MB/t), Middels (≈ 1,5 GB/t), Egendefinert (MB per time) */
export type RecCompress = 'off' | 'small' | 'medium' | 'custom';
export const REC_COMPRESS: { id: RecCompress; label: string; hint: string }[] = [
  { id: 'off', label: 'Av', hint: 'Som sendt' },
  { id: 'small', label: 'Liten', hint: '≈ 840 MB/t' },
  { id: 'medium', label: 'Middels', hint: '≈ 1,5 GB/t' },
  { id: 'custom', label: 'Egendefinert', hint: 'MB per time' },
];
export const COMPRESS_MB: Record<'small' | 'medium', number> = { small: 840, medium: 1500 };
export type RecCompressCodec = 'auto' | 'hevc' | 'h264';
export const REC_CODECS: { id: RecCompressCodec; label: string }[] = [
  { id: 'auto', label: 'Automatisk' },
  { id: 'hevc', label: 'H.265' },
  { id: 'h264', label: 'H.264' },
];
/** Bytes per time for et valg (null = av) */
export const compressBytesPerHour = (mode: RecCompress, customMb: number | null | undefined): number | null =>
  mode === 'small' ? COMPRESS_MB.small * 1e6 : mode === 'medium' ? COMPRESS_MB.medium * 1e6 : mode === 'custom' ? Math.min(6000, Math.max(200, customMb || 900)) * 1e6 : null;
/** Komprimeringen på et opptak */
export interface RecCompression {
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped' | null;
  /** 0–1 mens den går */
  progress: number | null;
  running?: boolean;
  error: string | null;
  originalSize: number | null;
  size: number | null;
  encoder: string | null;
  codec: 'hevc' | 'h264' | null;
  hardware: boolean;
  height: number | null;
  /** Ventet størrelse med valget */
  targetBytes: number | null;
  at: string | null;
}
/** Felt for komprimering på opptak og regler */
export interface CompressFields {
  compress?: RecCompress;
  compressLabel?: string;
  /** null = standarden fra innstillingene */
  compressOverride?: RecCompress | null;
  compressMbPerHour?: number | null;
  compressBytesPerHour?: number | null;
}
export type RecRepeat = 'once' | 'daily' | 'weekdays' | 'weekly';
export const REPEAT_LABEL: Record<RecRepeat, string> = { once: 'Én gang', daily: 'Daglig', weekdays: 'Ukedager', weekly: 'Ukentlig' };
export interface RecConflictInfo {
  withIds: string[];
  withTitles: string[];
  from: string;
  to: string;
  limit: number;
}
export type RecordingStatus = 'scheduled' | 'recording' | 'done' | 'failed' | 'cancelled';
export interface Recording extends CompressFields {
  id: string;
  ruleId: string | null;
  kind: 'program' | 'series' | 'manual';
  /** Skjold-kanalen */
  channelId: string;
  channelName: string;
  logoUrl: string | null;
  logoBackground: string | null;
  color: string | null;
  programId: string | null;
  title: string;
  episodeTitle: string | null;
  overview: string | null;
  imageUrl: string | null;
  isRepeat: boolean;
  start: string;
  end: string;
  prePad: number;
  postPad: number;
  /** Med buffer */
  recordFrom: string;
  recordTo: string;
  status: RecordingStatus;
  error: string | null;
  fileName: string | null;
  size: number | null;
  restarts: number;
  commercials: { status: 'pending' | 'running' | 'done' | 'failed' | 'off' | null; tool: 'comskip' | 'ffmpeg' | null; count: number; breaks: { start: number; end: number }[] };
  /** Elementet i biblioteket «Opptak» (spilles som en vanlig tittel) */
  itemId: string | null;
  createdBy: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationSeconds?: number;
  /** Venter på ledig plass (grensen for samtidige opptak) */
  waiting?: boolean;
  quality?: RecQuality;
  qualityLabel?: string;
  /** null = standardkvaliteten */
  qualityOverride?: RecQuality | null;
  resolution?: string | null;
  resolutionLabel?: string | null;
  bandwidth?: number | null;
  estimatedBytesPerHour?: number;
  estimatedBytes?: number;
  keepForever?: boolean;
  repeat?: RecRepeat;
  conflict?: RecConflictInfo | null;
  compression?: RecCompression;
}
export interface RecordingRule extends CompressFields {
  id: string;
  /** «series» = fra programoversikten, «manual» = gjentatt manuelt opptak */
  kind: 'series' | 'manual';
  /** Skjold-kanalen, eller «*» (alle kanaler) */
  channelId: string;
  allChannels?: boolean;
  channelName: string | null;
  logoUrl: string | null;
  logoBackground: string | null;
  title: string;
  newOnly: boolean;
  prePad: number;
  postPad: number;
  keepCount: number | null;
  keepDays: number | null;
  enabled: boolean;
  upcoming: number;
  recorded: number;
  createdBy: string | null;
  paused?: boolean;
  quality?: RecQuality;
  qualityLabel?: string;
  qualityOverride?: RecQuality | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  repeat?: RecRepeat | null;
  startTime?: string | null;
  durationMinutes?: number | null;
  weekday?: number | null;
  firstDate?: string | null;
  estimatedBytesPerHour?: number;
  nextStart?: string | null;
}
export interface DvrStatus {
  /** Mappen opptakene lagres i nå (reservemappen hvis den valgte ikke kan brukes) */
  folder: string;
  /** Mappen som er valgt i innstillingene */
  configuredFolder?: string;
  /** true = den valgte mappen kunne ikke brukes, så opptakene går til reservemappen */
  folderFallback?: boolean;
  /** Hvorfor den valgte mappen ikke kan brukes (null = i orden) */
  folderProblem?: string | null;
  disk: { free: number; total: number; used: number } | null;
  comskip: boolean;
  commercials: 'auto' | 'ffmpeg' | 'off';
  prePad: number;
  postPad: number;
  recordingNow: number;
  scheduled: number;
  failedRecently: number;
  quality?: RecQuality;
  maxConcurrent?: number;
  /** «Plass til ca. 42 timer i 720p» (med komprimering: i den komprimerte størrelsen) */
  estimate?: { quality: RecQuality; bytesPerHour: number; hours: number | null; compress?: RecCompress; uncompressedBytesPerHour?: number; uncompressedHours?: number | null };
  /** Komprimeringen: standardvalget, koderen som brukes og køen */
  compression?: DvrCompressionStatus;
  scheduledBytes?: number;
  enoughSpace?: boolean | null;
  conflicts?: number;
}
export interface DvrCompressionStatus {
  mode: RecCompress;
  label: string;
  mbPerHour: number | null;
  bytesPerHour: number | null;
  customMbPerHour: number;
  customMin: number;
  customMax: number;
  codec: RecCompressCodec;
  /** Det som brukes nå */
  codecUsed: 'hevc' | 'h264';
  encoder: string;
  /** Maskinvaren (null = programvare) */
  hardware: string | null;
  /** Maskinvaren feilet nylig (programvare brukes en stund) */
  hardwareProblem: string | null;
  queued: number;
  running: { id: string; title: string; progress: number } | null;
}
export interface RecConflict extends RecConflictInfo {
  recordingId: string;
  title: string;
}
export interface RecordingsOverview {
  status: DvrStatus;
  recordings: Recording[];
  rules: RecordingRule[];
  conflicts?: RecConflict[];
}
export interface DvrSettings {
  folder: string;
  prePad: number;
  postPad: number;
  commercials: 'auto' | 'ffmpeg' | 'off';
  quality: RecQuality;
  maxConcurrent: number;
  compress: RecCompress;
  compressMbPerHour: number;
  compressCodec: RecCompressCodec;
  status: DvrStatus;
  /** Mappene til seriebibliotekene (opptakene kan legges rett i Serier) */
  seriesFolders?: { library: string; folder: string }[];
}
export interface RecQualityOption {
  id: RecQuality;
  label: string;
  resolution: string | null;
  resolutionLabel: string | null;
  bandwidth: number;
  estimatedBytesPerHour: number;
  /** Lest fra kanalens hovedliste (ellers typisk verdi) */
  measured: boolean;
}
export interface RecCompressOptions {
  default: RecCompress;
  codec: RecCompressCodec;
  codecLabel: string;
  options: { id: RecCompress; label: string; bytesPerHour: number | null; mbPerHour: number | null }[];
  customMin: number;
  customMax: number;
}
export interface GuideSearch {
  query: string;
  programs: LiveProgram[];
  titles: { title: string; count: number; channelIds: string[]; nextStart: string; imageUrl: string | null; isSeries: boolean; exact: boolean }[];
}
export interface NewRecordingBody {
  programId?: string;
  series?: boolean;
  newOnly?: boolean;
  keepCount?: number | null;
  keepDays?: number | null;
  prePad?: number;
  postPad?: number;
  channelId?: string;
  start?: string;
  end?: string;
  title?: string;
  quality?: RecQuality | null;
  /** null = standarden */
  compress?: RecCompress | null;
  compressMbPerHour?: number | null;
  repeat?: RecRepeat;
  timeFrom?: string | null;
  timeTo?: string | null;
  allChannels?: boolean;
}

// ---- admin
export interface LiveAdminSource {
  id: string;
  kind: 'presets' | 'm3u';
  name: string;
  m3uUrl: string | null;
  xmltvUrl: string | null;
  userAgent: string | null;
  enabled: boolean;
  channelCount: number;
  enabledCount: number;
  inJellyfin: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}
export interface LiveAdminChannel {
  id: string;
  sourceId: string;
  sourceName: string | null;
  presetId: string | null;
  name: string;
  number: number | null;
  enabled: boolean;
  group: string | null;
  geo: string | null;
  geoLabel: string | null;
  kids: boolean;
  color: string | null;
  logoUrl?: string | null;
  logoBackground?: string | null;
  hasGuide: boolean;
  streamUrl: string | null;
  /** Siste feil på strømmen fra serveren (f.eks. «NRK ga 403 på nøkkelen – …»), null når den virker */
  streamError?: string | null;
  /** Pluto TV (reklamen ligger i strømmen) */
  pluto?: boolean;
  /** Utgangen (node eller VPN) kanalen hentes gjennom (null = rett fra serveren); `own` = satt for kanalen selv */
  via?: { relayId: string | null; name: string | null; kind?: LiveRelayKind | null; own: boolean };
}

/**
 * «wireguard» = innebygd VPN (WireGuard-filen fra Proton limes inn i web; anbefalt), «proxy» = en VPN-proxy med egen
 * adresse (f.eks. Gluetun), «node» = en annen Skjold-node (Skjold Backup)
 */
export type LiveRelayKind = 'node' | 'proxy' | 'wireguard';

/** Tunnelen til en innebygd WireGuard-utgang (wireproxy på serveren) */
export interface LiveWgTunnel {
  state: 'stoppet' | 'starter' | 'kjører' | 'feil' | 'mangler';
  message: string | null;
  /** Siste kontakt med VPN-serveren (null = aldri) */
  handshakeAt: string | null;
  startedAt: string | null;
  restarts: number;
  /** De siste logglinjene (nøkler maskert) */
  log: string[];
}

/** WireGuard-oppsettet slik serveren viser det: aldri PrivateKey eller PresharedKey, bare at de er satt */
export interface LiveWgInfo {
  server: string | null;
  endpoint: string;
  endpointHost: string;
  addresses: string[];
  dns: string[];
  publicKey: string;
  privateKeySet: boolean;
  presharedKeySet: boolean;
  tunnel: LiveWgTunnel | null;
}

/** En utgang kanaler kan hentes gjennom: en annen Skjold-node (f.eks. på hytta) eller en VPN-proxy (f.eks. Danmark) */
export interface LiveRelay {
  id: string;
  /** Mangler hos eldre servere: da er det en node */
  kind?: LiveRelayKind;
  name: string;
  url: string;
  tokenSet: boolean;
  /** Bare VPN: brukernavnet for proxyen og om passordet er satt (passordet sendes aldri) */
  username?: string | null;
  passwordSet?: boolean;
  /** Bare wireguard: VPN-serveren, adressen i tunnelen og tunnelens status */
  wireguard?: LiveWgInfo | null;
  country: string | null;
  countryName: string | null;
  checkedAt: string | null;
}
export interface LiveRelayRoutes {
  groups: Record<string, string>;
  sources: Record<string, string>;
  /** Kanal → node-id eller «direkte» */
  channels: Record<string, string>;
}
export interface LiveRelayTest {
  ok: boolean;
  node: string | null;
  version: string | null;
  country: string | null;
  countryName: string | null;
  home: string | null;
  homeName: string | null;
  hosts: string[];
  svt: string | null;
  kind?: LiveRelayKind;
  /** Bare VPN: DRs svar gjennom proxyen («ok», «sperret», «svarte …») */
  dr?: string | null;
  /** Bare VPN: landet trafikken burde komme ut i */
  expected?: string | null;
  expectedName?: string | null;
  /** Forbindelsen virker, men noe er galt (feil land, DR sperrer) */
  warning?: string | null;
  /** Bare wireguard: tunnelens status */
  tunnel?: LiveWgTunnel | null;
  error: string | null;
  ms: number;
}
export interface LiveAdminOverview {
  engine: { mode: string; ready: boolean };
  settings: { internalUrl: string; internalUrlDefault: string; svtApiKeySet: boolean };
  relays?: LiveRelay[];
  routes?: LiveRelayRoutes;
  groups?: { id: string; label: string }[];
  sources: LiveAdminSource[];
  channels: LiveAdminChannel[];
  status: {
    channels: number;
    jellyfinChannels: number | null;
    logos?: { withLogo: number; channels: number; missing: { id: string; name: string; error: string | null }[] };
    guide: { updatedAt: string | null; programmes: number; withGuide: number; errors: string[] };
    guideTask: { state: 'running' | 'idle'; progress: number | null; lastRunAt: string | null; lastStatus: string | null; lastError: string | null } | null;
  };
}
export interface LivePreset {
  id: string;
  name: string;
  number: number;
  geo: string | null;
  geoLabel: string | null;
  language: string;
  kids: boolean;
  color: string;
  hasGuide: boolean;
  guideNote: string | null;
  sourceUrl: string;
  termsUrl: string;
  termsNote: string;
  added: boolean;
}
export interface LivePresetList {
  groups: { id: string; label: string; note: string; channels: LivePreset[] }[];
  notAvailable: { name: string; reason: string; alternative: string }[];
}

export const livetvApi = {
  channels: (signal?: AbortSignal) => request<LiveChannel[]>('/api/livetv/channels', { signal }),
  guide: (q: { from: string; to: string; channelIds?: string[] }, signal?: AbortSignal) =>
    request<LiveGuide>('/api/livetv/guide', { query: { from: q.from, to: q.to, channelIds: q.channelIds }, signal }),
  /** Søk i programoversikten på tvers av kanalene (8 dager frem) */
  searchGuide: (q: string, signal?: AbortSignal) => request<GuideSearch>('/api/livetv/guide/search', { query: { q }, signal }),
  program: (id: string) => request<LiveProgram & { channel: LiveChannel }>(`/api/livetv/programs/${encodeURIComponent(id)}`),
  /** `direct: true`: direkte via Skjold når kanalen kan det; `direct: false` + `fallbackReason`: tilbake til Jellyfin */
  play: (channelId: string, body: { quality?: QualityId; device?: DeviceProfile; direct?: boolean; fallbackReason?: string }) =>
    request<LivePlayback>(`/api/livetv/channels/${encodeURIComponent(channelId)}/playback`, { method: 'POST', body }),
  stop: (sessionId: string) => request<{ ok: true }>(`/api/hls/${encodeURIComponent(sessionId)}`, { method: 'DELETE', keepalive: true }),

  recordings: {
    list: (signal?: AbortSignal) => request<RecordingsOverview>('/api/livetv/recordings', { signal }),
    create: (body: NewRecordingBody) =>
      request<{ recording?: Recording; rule?: RecordingRule; overview: RecordingsOverview }>('/api/livetv/recordings', { method: 'POST', body }),
    cancel: (id: string) => request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    remove: (id: string) => request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    detect: (id: string) => request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}/commercials`, { method: 'POST' }),
    patchRule: (
      id: string,
      b: Partial<Pick<RecordingRule, 'newOnly' | 'prePad' | 'postPad' | 'keepCount' | 'keepDays' | 'enabled' | 'timeFrom' | 'timeTo'>> & {
        quality?: RecQuality | null;
        compress?: RecCompress | null;
        compressMbPerHour?: number | null;
      },
    ) => request<RecordingsOverview>(`/api/livetv/recordings/rules/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
    patch: (id: string, b: { quality?: RecQuality | null; prePad?: number; postPad?: number; keepForever?: boolean; compress?: RecCompress | null; compressMbPerHour?: number | null }) =>
      request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
    qualities: (channelId?: string | null, signal?: AbortSignal) =>
      request<{ channelId: string | null; default: RecQuality; qualities: RecQualityOption[]; compress?: RecCompressOptions }>('/api/livetv/recordings/qualities', {
        query: { channelId: channelId ?? undefined },
        signal,
      }),
    /** «Komprimer nå» (ferdig opptak) og stopp */
    compress: (id: string, b: { compress?: RecCompress; compressMbPerHour?: number } = {}) =>
      request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}/compress`, { method: 'POST', body: b }),
    stopCompress: (id: string) => request<RecordingsOverview>(`/api/livetv/recordings/${encodeURIComponent(id)}/compress`, { method: 'DELETE' }),
    /** «Se fra start»: HLS for et opptak som pågår (eller elementet i biblioteket når det er ferdig) */
    watch: (id: string) => request<{ itemId: string | null; url: string | null; live: boolean }>(`/api/livetv/recordings/${encodeURIComponent(id)}/watch`),
    removeRule: (id: string) => request<RecordingsOverview>(`/api/livetv/recordings/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    settings: () => request<DvrSettings>('/api/admin/livetv/dvr'),
    saveSettings: (patch: Partial<Pick<DvrSettings, 'folder' | 'prePad' | 'postPad' | 'commercials' | 'quality' | 'maxConcurrent' | 'compress' | 'compressMbPerHour' | 'compressCodec'>>) =>
      request<DvrSettings>('/api/admin/livetv/dvr', { method: 'PATCH', body: patch }),
  },

  admin: {
    overview: () => request<LiveAdminOverview>('/api/admin/livetv'),
    presets: () => request<LivePresetList>('/api/admin/livetv/presets'),
    addPresets: (presetIds: string[]) => request<LiveAdminOverview>('/api/admin/livetv/presets', { method: 'POST', body: { presetIds } }),
    settings: (patch: { internalUrl?: string; svtApiKey?: string }) => request<LiveAdminOverview>('/api/admin/livetv/settings', { method: 'PATCH', body: patch }),
    addSource: (b: { name: string; m3uUrl: string; xmltvUrl?: string; userAgent?: string }) => request<LiveAdminOverview>('/api/admin/livetv/sources', { method: 'POST', body: b }),
    /** Gratis kanaler fra Free-TV-listen, ett land om gangen */
    freeTv: () => request<{ id: string; name: string; guide: boolean; added: boolean; pluto?: boolean }[]>('/api/admin/livetv/freetv'),
    addFreeTv: (country: string) => request<LiveAdminOverview>('/api/admin/livetv/freetv', { method: 'POST', body: { country } }),
    patchSource: (id: string, b: { name?: string; xmltvUrl?: string | null; userAgent?: string | null; enabled?: boolean }) =>
      request<LiveAdminOverview>(`/api/admin/livetv/sources/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
    reloadSource: (id: string) => request<LiveAdminOverview>(`/api/admin/livetv/sources/${encodeURIComponent(id)}/reload`, { method: 'POST' }),
    deleteSource: (id: string) => request<LiveAdminOverview>(`/api/admin/livetv/sources/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    patchChannel: (id: string, b: { enabled?: boolean; number?: number; name?: string }) =>
      request<LiveAdminOverview>(`/api/admin/livetv/channels/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
    deleteChannel: (id: string) => request<LiveAdminOverview>(`/api/admin/livetv/channels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    order: (ids: string[]) => request<LiveAdminOverview>('/api/admin/livetv/channels/order', { method: 'PUT', body: { ids } }),
    test: (id: string) => request<LiveChannelTest>(`/api/admin/livetv/channels/${encodeURIComponent(id)}/test`, { method: 'POST' }),
    refreshLogos: () => request<LiveAdminOverview>('/api/admin/livetv/logos/refresh', { method: 'POST' }),
    refresh: () => request<{ ok: boolean; errors: string[]; guideRefreshStarted: boolean; overview: LiveAdminOverview }>('/api/admin/livetv/refresh', { method: 'POST' }),
    /** «Utganger: Skjold-noder og VPN» */
    addRelay: (b: { kind?: LiveRelayKind; name: string; url?: string; token?: string; username?: string; password?: string; conf?: string }) =>
      request<LiveAdminOverview>('/api/admin/livetv/relays', { method: 'POST', body: b }),
    patchRelay: (id: string, b: { name?: string; url?: string; token?: string; username?: string; password?: string; conf?: string }) => request<LiveAdminOverview>(`/api/admin/livetv/relays/${encodeURIComponent(id)}`, { method: 'PATCH', body: b }),
    deleteRelay: (id: string) => request<LiveAdminOverview>(`/api/admin/livetv/relays/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    testRelay: (id: string) => request<LiveRelayTest>(`/api/admin/livetv/relays/${encodeURIComponent(id)}/test`, { method: 'POST' }),
    /** relayId: node-id, «direkte» (bare kanal) eller null (arv fra gruppen/kilden) */
    route: (kind: 'group' | 'source' | 'channel', key: string, relayId: string | null) =>
      request<LiveAdminOverview>('/api/admin/livetv/routes', { method: 'PUT', body: { kind, key, relayId } }),
  },
};

// ---- små hjelpere delt av sidene og spilleren
const timeFmt = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit' });
export const clock = (iso: string | number | Date) => timeFmt.format(new Date(iso));
export const span = (p: Pick<LiveProgram, 'start' | 'end'>) => `${clock(p.start)}–${clock(p.end)}`;
export function progressOf(p: Pick<LiveProgram, 'start' | 'end'> | null | undefined, at = Date.now()): number {
  if (!p) return 0;
  const s = Date.parse(p.start);
  const e = Date.parse(p.end);
  return e > s ? Math.min(1, Math.max(0, (at - s) / (e - s))) : 0;
}
export const isAiring = (p: Pick<LiveProgram, 'start' | 'end'>, at = Date.now()) => Date.parse(p.start) <= at && Date.parse(p.end) > at;
/** Initialer til kanalbrikken når kanalen ikke har logo (vi bruker ikke kringkasternes logoer). */
export function channelMark(name: string): string {
  const compact = name.replace(/\s+/g, ' ').trim();
  if (compact.length <= 6) return compact;
  const words = compact.split(' ');
  return words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 4).toUpperCase() : compact.slice(0, 5);
}

/** «Test kanalen»: hva serveren fant i strømmen (varianter, kodeker, om det finnes bilde). */
export interface LiveStreamDiagnosis {
  ok: boolean;
  source: string;
  address: string;
  steps: { label: string; ok: boolean; detail: string }[];
  variants: { bandwidth: number; resolution: string | null; codecs: string; audioOnly: boolean; separateAudio: boolean; chosen: boolean }[];
  audioTracks: { name: string; language: string | null; chosen: boolean }[];
  segment: { format: string; video: string | null; audio: string[]; encrypted: boolean } | null;
  hasVideo: boolean | null;
  /** Medielisten: listetype (EVENT/VOD/null), første sekvensnummer, antall segmenter */
  playlist?: { type: 'EVENT' | 'VOD' | null; mediaSequence: number; segments: number; targetDuration: number | null; live: boolean; event: boolean; discontinuities?: number } | null;
  /** Skjøtene (#EXT-X-DISCONTINUITY, reklameavbrudd hos Pluto): de siste delene og kodekene i dem */
  discontinuity?: {
    count: number;
    parts: { index: number; segments: number; seconds: number; format: string; video: string | null; audio: string[] }[];
    differentCodecs: boolean;
  } | null;
  /** AES-128: vertsnavn, maskert adresse, IV og svaret med og uten overskrifter (aldri selve nøkkelen) */
  key?: {
    method: string;
    host: string;
    address: string;
    iv: string;
    attempts: { label: string; status: number | null; bytes: number; ok: boolean; error?: string }[];
    works: string | null;
    error: string | null;
  } | null;
  verdict: string;
}

/** «Test»: Jellyfin-veien – tuneren, hva Jellyfin har hentet fra Skjold og den siste ffmpeg-loggen (maskert). */
export interface LiveJellyfinCheck {
  tuner: { ok: boolean; expected: string; actual: string | null; detail: string } | null;
  ffmpeg: {
    name: string;
    at: string | null;
    command: string | null;
    input: string | null;
    inputKind: 'skjold' | 'annen-skjold' | 'kilden' | 'ukjent';
    kind: 'hardware' | 'source' | 'stopped' | 'other';
    reason: string | null;
    errorLines: string[];
  } | null;
  hits: { feed: string | null; media: string | null; key: string | null };
  needsRefresh: boolean;
  verdict: string;
  error: string | null;
}

export interface LiveChannelTest {
  ok: boolean;
  ms: number;
  error: string | null;
  diagnosis?: LiveStreamDiagnosis | null;
  transcoding?: { hwAccel: string; hwFallback: boolean };
  /** Kan kanalen spilles direkte via Skjold (H.264 + AAC, ingen DRM)? */
  direct?: { ok: boolean; codecs: string[]; reason: string | null };
  /** null når Jellyfin ikke er motoren; { error } når Jellyfin ikke svarte */
  jellyfin?: LiveJellyfinCheck | { error: string } | null;
  /** Utgangen (node eller VPN) kanalen ble hentet gjennom (null = rett fra serveren) */
  relay?: { id: string; kind?: LiveRelayKind; name: string; country: string | null; countryName: string | null } | null;
}

/** «12,4 GB» */
export function bytesText(n: number | null | undefined): string {
  if (n == null) return '–';
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v.toLocaleString('nb-NO', { maximumFractionDigits: v < 10 && i > 1 ? 1 : 0 })} ${units[i]}`;
}
