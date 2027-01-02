// Samme modell som Skjold Klang Server sender (server/src/types.ts).

export interface Quality {
  codec?: string;
  bitrate?: number;
  bitDepth?: number;
  sampleRate?: number;
  lossless?: boolean;
}

export interface Track {
  webPath?: string;
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  track?: number;
  disc?: number;
  durationMs?: number;
  coverId?: string;
  genre?: string;
  /** Utgivelsesåret (til musikkalderen i Recap og radio i samme tiår). */
  year?: number;
  /** Hvorfor sangen ble foreslått («Fordi du hører mye på …»), når den kommer fra anbefalingene. */
  reason?: string;
  starred?: boolean;
  quality?: Quality;
  alternatives?: string[];
  /** Podkast-episoder: lyden hentes rett fra utgiveren, og hvor langt du har hørt huskes. */
  url?: string;
  podcast?: { feedUrl: string; guid: string; resumeSec?: number; /** Videolenke fra episodebeskrivelsen (YouTube, VGTV). */ videoHint?: string };
  /** Radio: direktesendt strøm uten slutt (ingen spoling, ingen neste sang). */
  radio?: import('./radioTypes').RadioKanal;
  /** Lydbøker: én «sang» per fil. Kapitlene og plassen gjelder hele boka. */
  book?: { id: string; part: number; startSec: number; durationSec: number; chapters: BookChapter[]; resumeSec?: number };
}

export interface ServerUpdate {
  installed: boolean;
  version: string;
  /** Commit imaget ble bygget fra (bare i Docker-imaget). */
  build?: string | null;
  /** «docker»: Skjold Oppdaterer bytter ut containeren. «fil»: scripts/klang-update.sh i CT 104 (Proxmox). */
  mode?: 'docker' | 'fil' | null;
  /** Serveren kjører i Docker (da er Skjold Oppdaterer veien å gå). */
  docker?: boolean;
  /** Det Skjold Oppdaterer svarte, hvis den svarte, men sa nei. */
  problem?: string | null;
  pending: boolean;
  log: string | null;
  status: {
    state: 'idle' | 'checking' | 'updating' | 'building' | 'done' | 'failed';
    error: string;
    startedAt: string;
    finishedAt: string;
    checkedAt: string;
    branch: string;
    current: { hash: string; date: string; subject: string };
    behind: number;
    commits: { hash: string; date: string; subject: string }[];
    /** Det som allerede er installert (nyeste først). */
    history?: { hash: string; date: string; subject: string }[];
    /** Bare med Skjold Oppdaterer: imaget, containeren, den nyeste versjonen (kort digest) og en beskjed. */
    image?: string;
    container?: string;
    latest?: string;
    message?: string | null;
  } | null;
}

/** En avspillingsenhet i Lyrion (Squeezebox, Skjold S1/Node/Touch, Røst). */
export interface Output {
  id: string;
  name: string;
  kind: 'skjold' | 'squeezebox' | 'chromecast' | 'dlna';
  product?: string;
  model?: string;
  connected: boolean;
  playing: boolean;
  /** Rommet (Skjold-enhetens navn). */
  room?: string;
  /** Serveren fant den selv blant Lyrion-spillerne (ikke fra innstillingene). */
  auto?: boolean;
  /** Funnet av appen på nettet den er på («På dette nettet»): appen styrer Lyrion der direkte. */
  lan?: boolean;
  /** DLNA-spillerens UDN (spillere appen fant selv), så samme spiller ikke står to ganger. */
  udn?: string;
  /** Merke fra serveren, f.eks. «Via Skjold Cloud» for Skjold-enhetene serveren fant gjennom Skjold Cloud. */
  merke?: string;
  /** Enheter fra Skjold Cloud: false når den verken svarer på hjemmenettet eller via Skjold Cloud. */
  tilgjengelig?: boolean;
  /** Hvor serveren fant spilleren, f.eks. «funnet av Skjold-finner» eller «lagt til for hånd». */
  funnet?: string;
  /** Lyrion-serveren spilleren hører til, når serveren kjenner flere. */
  server?: { id: string; navn: string };
}

/** En Lyrion-server i utgangslista (når serveren kjenner flere). */
export interface LyrionServer { id: string; navn: string; url: string; funnet: string }

/** DLNA i innstillingene. */
export interface DlnaInnstillinger {
  spillere: { id: string; navn: string; location: string; svarer: boolean; kilder: string[]; manuell: boolean; gapless?: boolean }[];
  manuelle: string[];
  ssdp: boolean;
  finner: { url: string | null; koblet: boolean; feil?: string; tid?: string } | null;
  sok: { sist: number | null; nettsok: number | null; nett: string[] };
  lyrion: { url: string; navn: string; funnet: string }[];
}

export interface OutputStatus {
  koVersjon?: number;
  antall?: number;
  title?: string;
  artist?: string;
  playing: boolean;
  positionSec: number;
  durationSec: number;
  index: number;
  volume: number;
  /** Serveren stoppet enheten fordi den hoppet over flere sanger på rad (fikk ikke hentet dem). */
  feil?: LydFeil;
}

/** «Enheten fikk ikke hentet sangen fra Skjold Musikk», med årsak og råd. */
export interface LydFeil {
  melding: string;
  årsak: string;
  råd: string;
  base?: string;
  /** Adressene som ble prøvd, og hvorfor hver feilet. */
  prøvd?: string[];
  /** Vis «Åpne innstillingen» (Innstillinger → Skjold Cast og høyttalere). */
  innstilling?: boolean;
  at?: number;
}

export interface PodcastShow {
  feedUrl: string;
  title: string;
  author?: string | null;
  image?: string | null;
  description?: string;
  categories?: string[];
  latestAt?: string | null;
  unplayed?: number;
  /** «podme» for podkaster fra Podme-abonnementet (feedUrl er da podme:<id>). */
  provider?: 'podme';
  premium?: boolean;
}

export interface EpisodeProgress {
  positionSec: number;
  durationSec?: number;
  completed: boolean;
  updatedAt: string;
}

export interface PodcastEpisode {
  guid: string;
  feedUrl: string;
  title: string;
  description?: string;
  publishedAt?: string;
  durationSec?: number;
  audioUrl: string;
  image?: string;
  season?: number;
  episode?: number;
  show?: string;
  progress?: EpisodeProgress | null;
}

export interface PodcastFeed extends PodcastShow {
  episodes: PodcastEpisode[];
  subscribed: boolean;
  progress: Record<string, EpisodeProgress>;
}

export interface PodcastRecap {
  year: number;
  seconds: number;
  episodes: number;
  finishedDays: number;
  showCount: number;
  top: { title: string; image?: string | null; seconds: number; episodes: number; peakMonth: number }[];
  categories: { name: string; count: number }[];
}

export interface PodcastHome {
  recap?: PodcastRecap | null;
  shows: PodcastShow[];
  latest: PodcastEpisode[];
  inProgress: PodcastEpisode[];
  /** Hvorfor Podme-podkastene mangler, hvis noe feilet. */
  podmeShared?: boolean;
  podmeError?: string | null;
}

export interface Album {
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  artistId?: string;
  year?: number;
  coverId?: string;
  trackCount?: number;
  durationMs?: number;
  genre?: string;
  addedAt?: string;
  starred?: boolean;
  plays?: number;
  alternatives?: string[];
}

export interface AlbumWithTracks extends Album {
  webPath?: string;
  tracks: Track[];
}

export interface Artist {
  id: string;
  sourceId: string;
  name: string;
  coverId?: string;
  albumCount?: number;
}

export interface ArtistWithAlbums extends Artist {
  webPath?: string;
  albums: Album[];
  /** Hele katalogen fra YouTube Music, merket med hva du har (når Yubal er på). */
  discography?: ArtistDiscography | null;
  /** Det du selv har hørt (Klang-loggen). tracks: tittel i små bokstaver → antall. */
  listening?: { plays: number; minutes: number; tracks: Record<string, number> };
}

export interface Playlist {
  id: string;
  sourceId: string;
  name: string;
  trackCount?: number;
  durationMs?: number;
  coverId?: string;
  smart?: boolean;
}

export interface PlaylistWithTracks extends Playlist {
  tracks: Track[];
}

export interface Warning {
  sourceId: string;
  message: string;
}

export interface RemoteItem {
  kind: 'song' | 'album';
  title: string;
  artist: string;
  year?: number | null;
  durationMs?: number | null;
  thumbnail?: string;
  url: string;
  /** Allerede sendt til Yubal. */
  requested?: boolean;
  /** Offentlig spilletall fra YouTube Music («1,9 mrd. avspillinger»). */
  plays?: string;
}

/** Et album eller en sang i en artists katalog fra YouTube Music, sammenlignet med biblioteket ditt. */
export interface DiscItem extends RemoteItem {
  have: boolean;
  localId?: string;
  track?: Track;
}

export interface ArtistDiscography {
  name: string;
  thumbnail?: string;
  /** «42 mill. månedlige lyttere» fra YouTube Music. */
  audience?: string;
  localId?: string;
  albums: DiscItem[];
  singles: DiscItem[];
  songs: DiscItem[];
}

export interface SearchResponse {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  remote: RemoteItem[];
  /** Offentlige spillelister på YouTube Music. */
  playlists?: RemotePlaylist[];
  artist?: ArtistDiscography | null;
  warnings: Warning[];
}

/** En offentlig spilleliste på YouTube Music («Julelåter», «Christmas Hits» …). */
export interface RemotePlaylist { id: string; title: string; owner: string; thumbnail?: string; url: string }
export interface RemotePlaylistFull extends RemotePlaylist { items: DiscItem[]; requested?: boolean }

export interface HomeResponse {
  /** Snarveiene øverst: sangene du spiller mest, så favoritter og nytt. */
  quickTracks?: Track[];
  jumpBackIn?: Album[];
  favoriteArtists?: Artist[];
  moreLike?: { artist: Artist; albums: Album[] } | null;
  likedAlbums?: Album[];
  forgotten?: Track[];
  recentlyAdded: Album[];
  mostPlayed: Album[];
  random: Album[];
  playlists: Playlist[];
  warnings: Warning[];
}

export type SourceKind = 'navidrome' | 'jellyfin' | 'plex';

export interface SourceInfo {
  personal?: boolean;
  id: string;
  kind: SourceKind;
  name: string;
  url: string;
  username: string | null;
  hasPassword: boolean;
  hasToken: boolean;
  enabled: boolean;
  priority: number;
  /** Brukerne som har tilgang til kilden (tom = alle). */
  users?: number[];
}

export interface SourceStatus {
  id: string;
  ok: boolean;
  message?: string;
  version?: string;
}

export interface Settings {
  duplicatePreference: 'quality' | 'priority';
  yubalUrl: string | null;
  ytmusicSearch: boolean;
  publicUrl: string | null;
  version: string;
  /** En GitHub-nøkkel er lagt inn (Android-appen kan oppdatere seg selv). */
  githubToken?: boolean;
}

/** En toppliste fra YouTube Music (Topp 100 Norge osv.). */
export interface ChartSummary {
  id: string;
  name: string;
  color: string;
  covers: string[];
  artists: string[];
  top: (RemoteItem & { rank: number })[];
}

export interface ChartFull {
  id: string;
  name: string;
  color: string;
  fetchedAt: string;
  items: (DiscItem & { rank: number })[];
}

export interface Lyrics {
  synced: boolean;
  lines: { startMs?: number; text: string; backing?: string; words?: { startMs: number; endMs: number; text: string; parts?: { startMs: number; endMs: number; length: number }[] }[] }[];
  unison?: { videoId: string; keyId: string; displayName: string };
  /** Hvor teksten kom fra: musikkfilene/kilden, Unison eller LRCLIB. */
  provider?: 'egen' | 'kilde' | 'lrclib' | 'unison' | 'lyricsplus';
  /** Ordtidene er anslått ut fra linjetidene. Kilden hadde bare linjer. */
  gjettet?: boolean;
}

export interface LyricsScanState {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  albums: number;
  albumsDone: number;
  tracks: number;
  found: number;
  fromSource: number;
  missing: number;
  skipped: number;
  current?: string;
  error?: string;
  stored: { total: number; found: number; synced: number };
  auto: boolean;
  lastScan?: string | null;
}

export interface YubalJob {
  download_stats?: { success: number; failed: number; skipped_by_reason?: Record<string, number> } | null;
  id: string;
  url: string;
  status: 'pending' | 'fetching_info' | 'downloading' | 'importing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  content_info?: { title: string; artist: string; track_count?: number | null; thumbnail_url?: string | null; kind?: string } | null;
  completed_at?: string | null;
  /**
   * Ferdige nedlastinger, slått opp i biblioteket av serveren (mangler på eldre servere).
   * ready: sporene kan spilles (én sang, hele albumet eller spillelista). scanning: Navidrome har ikke skannet den inn ennå.
   * missing: ferdig for over en time siden, men finnes ikke i biblioteket.
   */
  library?: { state: 'ready'; kind?: 'song' | 'album' | 'playlist'; tracks: Track[]; albumId?: string; playlistId?: string } | { state: 'scanning' } | { state: 'missing' };
}

export interface YubalState {
  configured: boolean;
  online: boolean;
  jobs: YubalJob[];
  /** Serveren ser at Yubal trolig lagrer et annet sted enn musikkmappa Navidrome leser (mangler når alt ser riktig ut). */
  warning?: string;
}

export interface Recap {
  year: number;
  /** 1–12 for månedlig Recap, ellers null. */
  month?: number | null;
  minutes: number;
  plays: number;
  bySource: { sourceId: string; minutes: number }[];
  topArtists: { name: string; minutes: number; plays: number; coverId?: string | null }[];
  topTracks: { trackId: string; title: string; artist: string; coverId: string | null; plays: number }[];
  topAlbums: { albumId: string | null; title: string; artist: string; coverId: string | null; plays: number }[];
  topGenre: string | null;
  yubal: { albums: number; first: { title: string | null; artist: string | null } | null };
  firstPlay: { title: string; artist: string; playedAt: string } | null;
  biggestDay?: { date: string; minutes: number } | null;
  topPercent?: number | null;
  halves?: { label: string; minutes: number; artist: string | null; track: { title: string; artist: string; coverId: string | null } | null; genre: string | null }[];
  /** Musikkalder (som Spotify). Mangler på eldre servere; `forLiteData` når de fleste sangene mangler år. */
  musicAge?: MusicAge | { forLiteData: true; dekning: number } | null;
  /** Hva du hørte hvor (lyttekartet). Mangler på eldre servere, tom når lyttekartet er av. */
  places?: { name: string; minutes: number; artist: string | null }[];
}

// ---------- lyttekartet: hva du hørte hvor ----------

/** Det appen sender med en avspilling (bare når lyttekartet er slått på). */
export interface PlaceSignal { outputId?: string; room?: string; net?: string }

/** Et sted brukeren har laget («Hytta»), med rommene og nettverkene som hører til. */
export interface ListenPlace { id: number; navn: string; rom: string[]; nett: string[]; lat: number | null; lon: number | null }

export interface PlaceSummary {
  id: number;
  navn: string;
  minutter: number;
  avspillinger: number;
  toppArtister: { navn: string; minutter: number; coverId: string | null }[];
  toppSanger: { trackId: string; title: string; artist: string; coverId: string | null; avspillinger: number }[];
  sist: string;
  /** «Hytta: mest Vømmøl, 42 t i år» */
  oppsummering: string;
}

export interface UnknownPlace { art: 'rom' | 'nett' | 'posisjon'; nokkel: string; etikett: string; minutter: number; avspillinger: number; toppArtist: string | null; lat?: number; lon?: number }

export interface ListenMap {
  pa: boolean;
  periode: string;
  steder: ListenPlace[];
  kart: { steder: PlaceSummary[]; ukjente: UnknownPlace[]; medSted: number };
}

// ---------- «Akkurat nå»: lister etter vær og tid ----------

export interface NowWeather { type: string; tempC: number | null; symbol?: string | null; tekst: string }
export interface NowList { id: string; tittel: string; forklaring: string; tracks: Track[] }
export interface NowResponse { vaer: NowWeather | null; sted: string | null; lister: NowList[] }
export interface NowSettings { pa: boolean; posisjon: string | null; navn: string | null; fraEnv: boolean; tidssone: string }

export interface MusicAge {
  /** Alderen du «ville hatt» hvis musikken du hører mest på, kom ut da du var 18. */
  alder: number;
  /** Året musikken din samler seg rundt. */
  aar: number;
  tiar: number;
  /** «2000-tallet». */
  tiarNavn: string;
  tiarAndel: number;
  tiarFordeling: { tiar: number; andel: number }[];
  /** Sangene som trekker alderen mest opp. */
  trekker: { title: string; artist: string; year: number; minutter: number; coverId: string | null; trackId: string | null }[];
  dekning: number;
}

export type Role = 'admin' | 'user';

export interface User {
  id: number;
  username: string;
  displayName: string | null;
  role: Role;
  createdAt?: string;
  /** Tofaktor (kode fra autentiseringsapp) er på. */
  twoFactor?: boolean;
  /** Versjon av profilbildet, eller null. */
  avatar?: string | null;
  /** Brukeren er koblet til en Skjold-konto («Logg inn med Skjold»). */
  skjold?: boolean;
  /** Profilbildet fra Skjold (offentlig adresse), når det er det som vises. Ellers null. */
  picture?: string | null;
  email?: string | null;
  /** Bare for brukeren selv: økten ble startet med «Logg inn med Skjold». */
  skjold_session?: boolean;
  /** Vis Skjold-ringen. For brukeren selv: bare i en Skjold-økt. I lister: Skjold-brukere. Appen går alltid via visRing (skjoldRing.ts). */
  ring?: boolean;
}

export interface PlaylistSyncItem { name: string; added: number; removed: number; created: string[]; notFound: number }
export interface PlaylistSyncState {
  enabled: boolean;
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  report: PlaylistSyncItem[];
  last: { finishedAt?: string; report: PlaylistSyncItem[]; error?: string } | null;
}

export interface GenreSummary { name: string; albums: number; coverIds: string[] }

export interface PredictPick { title: string; artist: string; url: string; kind: 'song' | 'album'; thumbnail?: string; reason: string; score: number; at: string }
export interface PredictState {
  enabled: boolean; perDay: number; albums: boolean; ready: boolean; usedToday: number;
  running: boolean; startedAt?: string; finishedAt?: string; error?: string;
  profile: { artist: string; weight: number }[]; picks: PredictPick[];
}

export interface NewResponse {
  added: Album[];
  fromArtists: DiscItem[];
  forYou: PredictPick[];
  profile: { artist: string; weight: number }[];
  charts?: { id: string; title: string; items: RemoteItem[] }[];
  because?: { title: string; items: RemoteItem[] }[];
  moreFrom?: { title: string; albums: Album[] }[];
  forgotten?: Track[];
  rediscover?: Album[];
  genres?: GenreSummary[];
  warnings: Warning[];
}

export interface PodcastVideo {
  url: string;
  title: string;
  channel?: string | null;
  source: 'youtube' | 'vgtv' | 'annet';
  durationSec?: number | null;
  thumbnail?: string | null;
  manual?: boolean;
}

// ---------- lydbøker og e-bøker ----------
export interface BookChapter { title: string; startSec: number; endSec: number }
export interface BookPart { index: number; title: string; durationSec: number; startSec: number; mime: string; ext: string }
export interface BookProgress { positionSec?: number; durationSec?: number; cfi?: string; percent: number; completed: boolean; updatedAt: string }
export type BookSource = 'lokal' | 'audiobookshelf';

export interface AudioBook {
  id: string;
  kind: 'lydbok';
  source: BookSource;
  title: string;
  author?: string;
  narrator?: string;
  series?: string;
  seriesIndex?: number;
  description?: string;
  language?: string;
  year?: number;
  genre?: string;
  durationSec: number;
  hasCover: boolean;
  partCount: number;
  chapterCount: number;
  addedAt: string;
  parts?: BookPart[];
  chapters?: BookChapter[];
  progress?: BookProgress | null;
}

export interface EBook {
  id: string;
  kind: 'ebok';
  source: BookSource;
  format: 'epub' | 'pdf' | 'cbz';
  title: string;
  author?: string;
  language?: string;
  series?: string;
  seriesIndex?: number;
  description?: string;
  sizeBytes: number;
  pageCount?: number;
  hasCover: boolean;
  addedAt: string;
  progress?: BookProgress | null;
}

export interface BooksHome {
  configured: { audio: boolean; ebook: boolean; audiobookshelf: boolean };
  /** Serveren kjører i Skjold OS. Mangler på eldre servere. */
  skjoldOs?: boolean;
  scanning: boolean;
  scannedAt: string | null;
  error: string | null;
  audiobooks: AudioBook[];
  ebooks: EBook[];
  progress: Record<string, BookProgress>;
}
