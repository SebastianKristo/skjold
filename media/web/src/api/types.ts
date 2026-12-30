// Typed models mirroring docs/API.md (v1). Times are seconds unless suffixed `Ms`.

export type QualityId =
  | 'original'
  | '1080p-20'
  | '1080p-8'
  | '1080p-4'
  | '1080p-2'
  | '720p-3'
  | '720p-2'
  | '720p-1.5'
  | '480p-1'
  | '360p-0.5';

export interface SystemInfo {
  name: string;
  version: string;
  setupRequired: boolean;
  remoteUrl: string | null;
  /** Request reached the server via Cloudflare / the internet. */
  isRemote?: boolean;
  /** Passwordless sign-in options (API v2). */
  auth?: { passkeys: boolean; deviceLogin: boolean; skjoldId: { enabled: boolean; label: string; appClientId?: string; passkey?: boolean; passkeyAccountUrl?: string | null }; cloud?: { paired: boolean } };
  /** Media engine: 'builtin' or 'jellyfin' (Jellyfin fetches metadata itself). */
  engine?: { mode: string; version: string | null };
  /** Sonarr/Radarr set up (docs/ARR.md) – «Søk og last ned», calendar releases and the server queue */
  arr?: { sonarr: boolean; radarr: boolean; requests: boolean };
  /** Household profiles (docs/PROFILES.md) */
  profiles?: { enabled: boolean };
  /** Direkte-TV (docs/DIREKTE-TV.md): «Direkte-TV» vises bare når det finnes kanaler */
  liveTv?: { channels: number; failedRecordings?: number };
  /** Gratis filmer (docs/GRATIS-FILMER.md): bare med når modulen er på; `visibility` sier hvem som ser den */
  freeFilms?: { enabled: boolean; visibility?: 'admins' | 'all' };
  /** Bare under førstegangsoppsettet: den lokale adressen serveren har funnet (casting og Skjold Cloud) */
  localUrl?: string | null;
}

export type SubtitleMode = 'off' | 'auto' | 'always' | 'forcedOnly';

export interface Preferences {
  favoriteChannels?: string[];
  smartLists?: string[];
  preferSDH?: boolean;
  subtitleFallbacks?: string[];
  subtitleLanguage: string | null;
  subtitleMode: SubtitleMode;
  audioLanguage: string | null;
  qualityWifi: QualityId;
  qualityCellular: QualityId;
  /** @deprecated speiler `skipIntro === 'auto'` (eldre klienter) – bruk skipIntro */
  autoSkipIntro: boolean;
  autoPlayNext: boolean;
  metadataLanguage: string;
  /** «Hopp over» (docs/API.md): 'ask' = knapp, 'auto' = hopp over med «Angre», 'off' = ingen knapp */
  skipIntro: SkipMode;
  skipRecap: SkipMode;
  skipCredits: SkipMode;
  skipCommercials: SkipMode;
  /** «Er du fortsatt der?»: episoder på rad uten at noen rører noe (0 = av) */
  stillWatchingAfter: number;
  /** «Spol tilbake når du fortsetter»: sekunder (0 = av) */
  resumeRewind: number;
  /** Aksentfargen (Innstillinger › Denne nettleseren › Utseende), se utils/accent.ts. Mangler på eldre servere. */
  accentTheme?: string;
  /** Bibliotek tatt ut av sidepanelet (vises under «Mer»). Mangler på eldre servere – da lagres valget i nettleseren. */
  sidebarHidden?: string[];
  /** Rekkefølgen på bibliotekene i sidepanelet. */
  sidebarOrder?: string[];
  /** «Slett etter sett»: standardvalget for nye nedlastinger */
  downloadsDeleteWatched?: boolean;
}

export type SkipMode = 'ask' | 'auto' | 'off';

export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
  preferences: Preferences;
  /** false for accounts created from a Skjold account until a password is chosen */
  hasPassword?: boolean;
  /** Name from Skjold (shown instead of the username when set) */
  displayName?: string | null;
  /** `/api/users/:id/avatar?v=…` (public) or null */
  avatarUrl?: string | null;
  /** 'skjold' = created from a Skjold account (Skjold Cloud) */
  source?: string | null;
  /** true when this session came from «Logg inn med Skjold» / Skjold Cloud – the web shows the Skjold ring.
   * Only on the signed-in user (`/api/me`, `AuthResponse.user`). */
  skjoldSession?: boolean;
  /** Tied to a Skjold account (from Skjold Cloud or linked under Innlogging) – shows the Skjold ring too */
  skjoldLinked?: boolean;
  active?: boolean;
  /** Household profile fields (docs/PROFILES.md) */
  avatar?: { kind: 'emoji'; value: string; bg: string } | null;
  isKid?: boolean;
  maxRating?: string | null;
  hasPin?: boolean;
  inHousehold?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Quality {
  id: QualityId;
  label: string;
  maxHeight: number | null;
  videoBitrate: number | null;
  audioBitrate: number | null;
}

export type ItemType = 'movie' | 'show' | 'season' | 'episode';

export interface UserData {
  played: boolean;
  position: number;
  progress: number;
  lastPlayedAt: string | null;
  favorite: boolean;
  playCount: number;
}

export interface ItemSummary {
  id: string;
  type: ItemType;
  title: string;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  thumbUrl: string | null;
  logoUrl: string | null;
  rating: number | null;
  officialRating: string | null;
  runtime: number | null;
  genres: string[];
  showId: string | null;
  showTitle: string | null;
  seasonId: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  /** Episoder: tittelen er bare «Episode N» (serveren fant ikke noe ekte navn). Se utils/episodeTitle.ts. */
  titleIsGeneric?: boolean;
  /** Multi-episode files (S01E01E02). */
  episodeEnd?: number | null;
  childCount: number | null;
  unplayedCount: number | null;
  premiereDate?: string | null;
  addedAt?: string;
  /** Episodes only (for episode lists). */
  overview?: string | null;
  /** Short quality badges, e.g. ["4K", "HDR", "ATMOS"]. May be missing on older servers. */
  badges?: string[];
  /** Film/serie uten treff (ingen TMDB/IMDb/TVDB-id) – kortet viser «UTEN TREFF». */
  unmatched?: true;
  userData: UserData;
}

export interface Credit {
  personId: string;
  name: string;
  role: string;
  profileUrl: string | null;
  /** Episodes: guest star of this episode (the show's regulars come first). */
  guest?: boolean;
}

export type HdrType = 'SDR' | 'HDR10' | 'HLG' | 'DV';

export interface VideoInfo {
  codec: string;
  width: number;
  height: number;
  profile: string | null;
  hdr: HdrType;
  bitDepth: number;
}

export interface AudioTrack {
  index: number;
  language: string | null;
  title: string | null;
  codec: string;
  channels: number;
  default: boolean;
}

export type SubtitleSource = 'embedded' | 'external' | 'downloaded' | 'uploaded';

export interface SubtitleTrack {
  hearingImpaired?: boolean;
  id: string;
  language: string | null;
  title: string | null;
  format: string;
  source: SubtitleSource;
  forced: boolean;
  default: boolean;
  textBased: boolean;
  offsetMs: number;
  edited: boolean;
  url: string | null;
}

export interface MediaSource {
  chapters?:{start:number;title:string|null}[];
  id: string;
  path: string;
  container: string;
  size: number;
  duration: number;
  bitrate: number;
  video: VideoInfo | null;
  audioTracks: AudioTrack[];
  subtitleTracks: SubtitleTrack[];
  /** Navnet på utgaven: «Director's Cut», ellers oppløsningen («4K HDR») – docs/API.md «Flere utgaver» */
  name?: string;
  /** Utgaven fra filnavnet, eller null */
  edition?: string | null;
}

/** «Medieinfo» (GET /api/items/:id/mediainfo, docs/API.md «Medieinfo»). Ukjente felt er null. */
export interface MediaInfoVideo {
  index: number | null;
  displayTitle: string;
  codec: string | null;
  title: string | null;
  bitrate: number | null;
  bitDepth: number | null;
  chromaLocation: string | null;
  chromaSubsampling: string | null;
  codedWidth: number | null;
  codedHeight: number | null;
  colorPrimaries: string | null;
  colorRange: string | null;
  colorSpace: string | null;
  colorTransfer: string | null;
  frameRate: number | null;
  width: number | null;
  height: number | null;
  level: string | null;
  profile: string | null;
  refFrames: number | null;
  scanType: 'progressive' | 'interlaced' | null;
  hdr: string | null;
  pixelFormat: string | null;
  aspectRatio: string | null;
  default: boolean;
}
export interface MediaInfoAudio {
  index: number | null;
  displayTitle: string;
  codec: string | null;
  title: string | null;
  channels: number | null;
  channelLayout: string | null;
  bitrate: number | null;
  bitDepth: number | null;
  language: string | null;
  languageCode: string | null;
  profile: string | null;
  sampleRate: number | null;
  default: boolean;
  forced: boolean;
}
export interface MediaInfoSubtitle {
  index: number | null;
  displayTitle: string;
  codec: string | null;
  format: string | null;
  title: string | null;
  language: string | null;
  languageCode: string | null;
  hearingImpaired: boolean;
  forced: boolean;
  default: boolean;
  external: boolean;
  textBased: boolean;
  source: string;
  provider: string | null;
  path: string | null;
}
export interface MediaInfoFile {
  id: string;
  name: string | null;
  edition: string | null;
  path: string;
  fileName: string;
  size: number | null;
  container: string | null;
  duration: number | null;
  bitrate: number | null;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  videoResolution: string | null;
  videoFrameRate: string | null;
  videoCodec: string | null;
  videoProfile: string | null;
  audioCodec: string | null;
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
  files: MediaInfoFile[];
  episodes: MediaInfoEpisode[] | null;
  /** Admin og «Tillat sletting av media» er på */
  canDelete: boolean;
}

/** Trailer eller ekstramateriale (GET /api/items/:id/extras). Spilles som vanlig på /play/:id. */
export type ExtraKind = 'trailer' | 'behindTheScenes' | 'deletedScene' | 'featurette' | 'interview' | 'short' | 'other';
export interface Extra {
  id: string;
  title: string;
  kind: ExtraKind;
  runtime: number | null;
  thumbUrl: string | null;
}

export type SegmentType = 'intro' | 'recap' | 'credits' | 'preview' | 'commercial';

export interface MediaSegment {
  id: string;
  type: SegmentType;
  start: number;
  end: number;
  source: 'detected' | 'manual' | 'chapter';
}

export interface ExternalIds {
  tmdb: number | null;
  imdb: string | null;
  tvdb: number | null;
}

export interface ItemDetail extends ItemSummary {
  criticRating?: number | null;
  /** Biblioteket elementet ligger i (Jellyfin-motoren; mangler i den innebygde). */
  libraryId?: string | null;
  originalTitle: string | null;
  overview: string | null;
  tagline: string | null;
  premiereDate: string | null;
  studios: string[];
  status: string | null;
  externalIds: ExternalIds;
  cast: Credit[];
  crew: Credit[];
  mediaSources: MediaSource[];
  seasons: ItemSummary[] | null;
  nextUp: ItemSummary | null;
  segments: MediaSegment[];
  lockedFields: string[];
  trailerUrl: string | null;
  /** Filen eller mappen på serveren (vises i «Rediger › Info»). */
  path?: string | null;
}

export type HomeRowReason = 'because' | 'genre' | 'favorites' | 'toprated' | 'unwatched';

export interface HomeRow {
  title: string;
  reason: HomeRowReason;
  items: ItemSummary[];
}

export interface HomeResponse {
  continueWatching: ItemSummary[];
  nextUp: ItemSummary[];
  recentMovies: ItemSummary[];
  recentShows: ItemSummary[];
  /** «Nylig utgitte episoder»: utgitt de siste 60 dagene, nyeste først, sette og usette (eldre servere sender ikke feltet). */
  recentlyReleasedEpisodes?: ItemSummary[];
  /** «Nylig utgitte filmer»: samme utvalg for filmer. */
  recentlyReleasedMovies?: ItemSummary[];
  featured: ItemDetail[];
  rows: HomeRow[];
  /** Enabled home sections in display order (Innstillinger › Server › Forside og visning › Forsiden). */
  sectionOrder?: string[];
}

export interface Library {
  id: string;
  name: string;
  type: 'movies' | 'shows';
  paths: string[];
  itemCount: number;
  lastScanAt: string | null;
}

export type SortKey = 'title' | 'year' | 'added' | 'rating' | 'played' | 'random' | 'premiere' | 'runtime';

export interface ItemsQuery {
  libraryId?: string;
  type?: ItemType | ItemType[];
  genre?: string;
  search?: string;
  sort?: SortKey;
  order?: 'asc' | 'desc';
  missingText?: string;
  unplayed?: boolean;
  favorite?: boolean;
  limit?: number;
  offset?: number;
}

export interface LetterIndex {
  letter: string;
  offset: number;
  count: number;
}

export interface RecommendedRow {
  key: string;
  title: string;
  /** Spørrestreng til Bibliotek-fanen, f.eks. «?tab=library&sort=added&order=desc». */
  seeAll?: string;
  items: ItemSummary[];
}

export interface CollectionSummary {
  id: string;
  kind: 'personal' | 'server';
  name: string;
  description: string | null;
  count: number;
  posterUrl: string | null;
  posters: string[];
  canEdit: boolean;
  updatedAt: string | null;
  contains?: boolean;
}

export interface CollectionDetail extends CollectionSummary {
  items: ItemSummary[];
}

export interface CollectionsResponse {
  collections: CollectionSummary[];
  server: { supported: boolean; canEdit: boolean; reason?: string };
}

export interface ItemsResponse {
  items: ItemSummary[];
  total: number;
}

export interface Genre {
  name: string;
  count: number;
  backdropUrl: string | null;
}

export interface Person {
  id: string;
  name: string;
  profileUrl: string | null;
  knownFor: string | null;
}

export type PersonLinkKind = 'imdb' | 'tmdb' | 'instagram' | 'x' | 'facebook' | 'tiktok' | 'youtube' | 'web';

export interface PersonDetail extends Person {
  /** Yrker på norsk («Skuespiller», «Produsent» …) – nyere servere */
  jobs?: string[];
  alsoKnownAs?: string[];
  links?: { kind: PersonLinkKind; url: string }[];
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  items: (ItemSummary & { role: string })[];
}

export interface SearchResponse {
  movies: ItemSummary[];
  shows: ItemSummary[];
  episodes: ItemSummary[];
  people: Person[];
}

export interface IdentifyResult {
  tmdbId: number;
  title: string;
  year: number | null;
  overview: string | null;
  posterUrl: string | null;
  type: string;
}

export type MetadataField =
  | 'title'
  | 'sortTitle'
  | 'originalTitle'
  | 'premiereDate'
  | 'year'
  | 'officialRating'
  | 'rating'
  | 'studios'
  | 'tagline'
  | 'overview'
  | 'genres'
  | 'tags';

export interface MetadataPatch {
  title?: string;
  sortTitle?: string | null;
  originalTitle?: string | null;
  year?: number | null;
  /** ÅÅÅÅ-MM-DD */
  premiereDate?: string | null;
  overview?: string | null;
  tagline?: string | null;
  genres?: string[];
  tags?: string[];
  studios?: string[];
  officialRating?: string | null;
  /** 0–10 (fellesskapets vurdering, vises som 0–5 stjerner) */
  rating?: number | null;
  /** Lås feltene uten å endre dem. */
  lock?: MetadataField[];
  /** Lås opp (oppdateres igjen ved neste metadata-oppdatering). */
  unlock?: MetadataField[];
  /** Jellyfin: ingen felt overskrives ved oppdatering. */
  lockAll?: boolean;
}

export type EditImageKind = 'poster' | 'backdrop' | 'logo' | 'thumb';

/** GET /api/items/:id/metadata */
export interface MetadataEditorInfo {
  fields: MetadataField[];
  values: Partial<Record<MetadataField, string | number | string[] | null>>;
  lockedFields: string[];
  /** null = motoren har ikke «lås alle» */
  lockAll: boolean | null;
  imageKinds: EditImageKind[];
  ratingOptions: string[];
}

export interface ImageCandidate {
  url: string;
  thumbUrl: string;
  provider: string | null;
  width: number | null;
  height: number | null;
  language: string | null;
  rating: number | null;
  votes: number | null;
}

export interface DeviceProfile {
  name: string;
  containers: string[];
  videoCodecs: string[];
  audioCodecs: string[];
  maxHeight?: number;
  supportsHdr?: boolean;
  /** Exact direct-play combinations (canPlayType per container). */
  directPlay?: DirectPlayEntry[];
  /** What the HLS player decodes (MSE for hls.js). */
  hlsVideoCodecs?: string[];
  hlsAudioCodecs?: string[];
}

export interface DirectPlayEntry {
  container: string;
  videoCodecs: string[];
  audioCodecs: string[];
}

export interface PlaybackRequest {
  mediaSourceId?: string;
  quality?: QualityId;
  startPosition?: number;
  audioIndex?: number;
  subtitleId?: string | null;
  burnSubtitles?: boolean;
  device: DeviceProfile;
  /** The browser could not play the direct file – ask for HLS (remux / transcode). */
  noDirectPlay?: boolean;
  /** The browser could not play the HLS stream either – full transcode to H.264 / AAC. */
  forceTranscode?: boolean;
  /**
   * Serveren finner startposisjonen fra den lagrede posisjonen (`startPosition` er da `?t=` eller utelatt), så
   * spilleren slipper å vente på elementet først. `rewind` = «Spol tilbake når du fortsetter», `party` = «Se sammen».
   */
  resume?: { rewind: number; party?: boolean };
}

export interface PlaybackInfo {
  sessionId: string;
  method: 'direct' | 'remux' | 'transcode';
  url: string;
  isHls: boolean;
  duration: number;
  startPosition: number;
  mediaSourceId: string;
  quality: QualityId;
  audioTracks: AudioTrack[];
  subtitleTracks: SubtitleTrack[];
  selectedAudioIndex: number | null;
  selectedSubtitleId: string | null;
  /** Image subtitle burned into the video – don't render it client side. */
  subtitleBurnedIn?: boolean;
  segments: MediaSegment[];
  nextEpisode: ItemSummary | null;
  /** Human readable (Norwegian), e.g. "lydkodek dts støttes ikke". */
  transcodeReasons?: string[];
  trickplayUrl: string | null;
  /** Thumbnail sheets for scrubbing previews (null until generated). */
  trickplay?: Trickplay | null;
}

export interface Trickplay {
  interval: number;
  width: number;
  height: number;
  columns: number;
  rows: number;
  count: number;
  /** Template with {index}, e.g. "/api/trickplay/<id>/320/{index}.jpg". */
  sheetUrl: string;
}

export interface ProgressReport {
  itemId: string;
  sessionId?: string;
  position: number;
  paused: boolean;
  event?: 'start' | 'progress' | 'stop';
}

export interface SubtitleCue {
  index: number;
  start: number;
  end: number;
  text: string;
}

export interface SubtitleSearchResult {
  hashMatch?: boolean;
  forced?: boolean;
  provider: string;
  id: string;
  language: string;
  release: string;
  downloads: number;
  rating: number;
  hearingImpaired: boolean;
  fileName: string;
}

export type DownloadStatus = 'queued' | 'processing' | 'ready' | 'failed';

/** Reisevalgene (GET /api/downloads/presets). */
export type TravelPresetId = 'original' | 'high' | 'medium' | 'small';
export interface TravelPreset {
  id: TravelPresetId;
  label: string;
  hint: string;
  quality: QualityId;
}

export interface DownloadEstimate {
  itemId: string;
  quality: QualityId;
  count: number;
  bytes: number | null;
}

export interface DownloadJob {
  id: string;
  itemId: string;
  quality: QualityId;
  /** reisevalget kvaliteten hører til, ellers null (eldre servere: mangler) */
  preset?: TravelPresetId | null;
  /** «slett etter sett» */
  deleteWatched?: boolean;
  error?: string | null;
  status: DownloadStatus;
  progress: number;
  size: number | null;
  fileUrl: string | null;
  item: ItemSummary;
  subtitles: SubtitleTrack[];
}

export interface FsListing {
  path: string;
  parent: string | null;
  dirs: string[];
}

export type HwAccel = 'none' | 'vaapi' | 'qsv' | 'nvenc' | 'videotoolbox';

export interface ServerSettings {
  serverName: string;
  tmdbApiKey: string;
  openSubtitlesApiKey: string;
  openSubtitlesUsername: string;
  openSubtitlesPassword: string;
  metadataLanguage: string;
  remoteUrl: string;
  hwAccel: HwAccel;
  transcodeThreads: number;
  segmentDetection: boolean;
}

export interface AdminUser {
  id: string;
  username: string;
  isAdmin: boolean;
}

export interface Task {
  id: string;
  type: string;
  title: string;
  progress: number;
  status: string;
  startedAt: string | null;
  /** Stabil type (scan, segments, trickplay, arr-download …) – docs/API.md «Aktivitet». */
  kind?: string;
  /** Norsk etikett: «Skanner Serier», «Lager forhåndsbilder». */
  label?: string;
  /** Det som behandles nå: «Suits – Sesong 6», «Fant: The Blacklist · S11 E3». */
  item?: string | null;
  finishedAt?: string | null;
  /** Ferdig skanning: «Serier: 3 nye (The Blacklist S11 E3 …)» eller «Ingen nye filer». */
  result?: string | null;
  /** Skanning: nye filmer og episoder så langt / til sammen. */
  newItems?: number;
  /** Hvem som startet skanningen: manual, auto, periodic, arr, jellyfin. */
  source?: string;
}

/** GET /api/libraries/changes – endres når noe nytt er lagt til i biblioteket. */
export interface LibraryChanges {
  version: number;
  changedAt: string | null;
  summary: string | null;
}

export interface Device {
  id: string;
  name: string;
  type: string;
  createdAt: string;
  lastSeenAt: string | null;
  current: boolean;
}

export interface PlaybackSession {
  id: string;
  user?: string;
  itemId: string;
  device?: string;
  method: string;
  position?: number;
  active?: boolean;
  title: string | null;
}

/** GET /api/calendar?from&to – episodes grouped by air date. */
export interface CalendarDay {
  date: string;
  items: (ItemSummary & { premiere?: boolean })[];
}

/** The signed-in user's own rating of an item (1–10, shown as 1–5 stars), or null. */
export interface UserRating {
  rating: number | null;
}

/** GET /api/items/:id/theme (docs/API.md «Temamusikk») */
export interface ThemeInfo {
  available: boolean;
  /** /api/items/<ownerId>/theme/audio?v=… – bruk mediaUrl() (token i adressen) */
  url?: string;
  title?: string;
  /** Serien eller filmen sangen hører til */
  ownerId?: string;
  /** Bare for administratorer (`?admin=1`): hvor sangen hører hjemme og om Skjold kan endre den */
  admin?: ThemeAdminInfo;
}

/** «Legg til temasang …» (docs/API.md «Temamusikk») */
export interface ThemeAdminInfo {
  ownerId: string;
  ownerType: 'show' | 'movie';
  ownerTitle: string;
  /** Mappen slik biblioteket (Jellyfin) ser den */
  folder: string | null;
  /** theme.* som ligger i mappen nå */
  file: string | null;
  canEdit: boolean;
  /** Hvorfor Skjold ikke kan endre sangen */
  problem: string | null;
  /** Hvorfor det ikke spilles noen sang */
  reason: string | null;
  /** Temamusikk er på for serveren */
  enabled: boolean;
}

/** Svaret etter lagring eller fjerning */
export interface ThemeChange extends ThemeInfo {
  saved?: string;
  backup?: string | null;
  removed?: string[];
  /** Jellyfin har ikke sett endringen ennå – spør igjen om litt */
  pending: boolean;
}
