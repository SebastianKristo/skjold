// Typene appen bruker. API-et (bilder/docs/KONTRAKT.md) sender feltnavn med understrek (taken_at);
// normalize.ts gjør dem om hit, og tåler også camelCase, så små forskjeller i serveren ikke knekker appen.

export type Role = 'admin' | 'user';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatarUrl?: string | null;
  /** Brukeren har Skjold-konto. */
  skjold?: boolean;
  /** Denne økten er startet med «Logg inn med Skjold». */
  skjoldSession?: boolean;
  /** Vis Skjold-ringen rundt profilbildet (fra serveren). */
  ring?: boolean;
  /** Kontoen har eget passord (undefined: eldre server som ikke sier det). */
  hasPassword?: boolean;
}

export type AssetType = 'image' | 'video';

export interface Asset {
  treffMs?: number | null;
  id: string;
  type: AssetType;
  takenAt: string; // ISO-tid
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  isFavorite: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  thumbhash?: string | null;
  lat?: number | null;
  lon?: number | null;
  city?: string | null;
  country?: string | null;
  fileName?: string | null;
  /** Filstørrelsen i byte (for sortering etter størrelse i Søk). */
  fileSize?: number | null;
  /** Når bildet kom inn på serveren (for «Sist lagt til» i Søk). */
  addedAt?: string | null;
  /** Levende bilde (Apple Live Photo, Google eller Samsung Motion Photo): bildet har en kort video. */
  live?: boolean;
  /** Stabelen bildet er med i (like bilder tatt rett etter hverandre). */
  stackId?: string | null;
  /** Den låste mappa bildet ligger i (null = biblioteket). Bare eieren ser bilder i en mappe. */
  folderId?: string | null;
  /** I tidslinjen med stabler: antall synlige bilder i stabelen (bare på forsidebildet). */
  stackCount?: number | null;
}

/** En stabel (GET /api/stacks/:id): bildene i tidsrekkefølge og forsidebildet. */
export interface Stack {
  id: string;
  coverAssetId: string | null;
  /** «auto» (jobben), «user» (slått sammen for hånd) eller «immich». */
  source: string;
  coverChosen: boolean;
  count: number;
  assets: Asset[];
}

/** Boks i bildet, 0–1 av bredden/høyden: [x1, y1, x2, y2]. */
export type Box = [number, number, number, number];

export interface Face {
  id: string;
  personId?: string | null;
  personName?: string | null;
  box: Box;
}

export interface DetectedObject {
  label: string;
  score?: number;
  box?: Box | null;
}

export interface Exif {
  ev?: number | null;
  make?: string | null;
  model?: string | null;
  lens?: string | null;
  iso?: number | null;
  aperture?: number | null;
  shutter?: string | null;
  focalLength?: number | null;
  fileSize?: number | null;
  timezone?: string | null;
  /** EXIF-orienteringen til originalen (1–8). */
  orientation?: number | null;
}

export interface AssetDetail extends Asset {
  mimeType?: string | null;
  description?: string | null;
  exif: Exif;
  faces: Face[];
  objects: DetectedObject[];
  tags: { id?: string; name: string; source?: string }[];
  albums: { id: string; name: string }[];
  /** Videodelen av et levende bilde: om den er klar til å spilles, og hvor lang den er. */
  liveVideo?: { id: string; durationMs: number | null; ready: boolean } | null;
  /** Hvor bildet kom fra: «upload», «library» (mappe på serveren) eller «immich». */
  source?: string | null;
  /** Enheten som lastet opp (det appen sendte som device_id). */
  deviceId?: string | null;
  /** Når bildet kom til serveren. */
  uploadedAt?: string | null;
  /** HDR, når serveren vet det. */
  hdr?: boolean;
  /** Du eier bildet (og kan endre beskrivelse, dato og sted). Eldre servere sender det ikke: da antar vi ja. */
  isOwner?: boolean;
  /** Stabelen bildet er med i, med antall bilder (uten papirkurven). */
  stack?: { id: string; count: number; coverAssetId: string | null; source: string } | null;
}

export type TimelinePreview = Pick<Asset, 'id' | 'thumbhash'>;

export interface Bucket {
  previews?: TimelinePreview[];
  /** Antall bilder per dag, i rekkefølgen bildene kommer. Fra nyere servere. */
  days?: number[];
  bucket: string; // «2026-11»
  count: number;
}

export interface Album {
  id: string;
  name: string;
  description?: string | null;
  coverAssetId?: string | null;
  count: number;
  createdAt?: string;
  shared?: boolean;
  ownerName?: string | null;
  /** Din rolle: «owner» (eier), «editor» eller «viewer» (delt med deg). */
  role?: string | null;
  updatedAt?: string | null;
  /** Det nyeste bildet i albumet. */
  endDate?: string | null;
  /** Privat: vises aldri på skjermspareren «På denne dagen». */
  isPrivate?: boolean;
}

export interface AlbumMember {
  userId: string;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  skjold?: boolean;
  role: string;
}

export interface AlbumDetail extends Album {
  assets: Asset[];
  members: AlbumMember[];
}

export interface Person {
  id: string;
  name?: string | null;
  count: number;
  birthDate?: string | null;
  isHidden?: boolean;
  /** Skjold-kontoen personen er koblet til (bare eieren av biblioteket ser den). */
  skjold?: PersonSkjold | null;
  /** Personen er deg (koblet til din egen konto). */
  isMe?: boolean;
  /** «Del bildene av <navn> med <navn>» er slått på. */
  sharePhotos?: boolean;
  /** Skjold-profilbildet brukes som omslag. */
  useAvatar?: boolean;
}

export interface PersonSkjold {
  sub?: string | null;
  userId?: string | null;
  name?: string | null;
  email?: string | null;
  picture?: string | null;
}

/** En Skjold-konto som kan kobles til en person (GET /api/people/:id/kandidater). */
export interface Kandidat {
  sub?: string | null;
  userId?: string | null;
  name: string;
  email: string;
  picture?: string | null;
  /** Kontoen har en bruker på denne serveren (kan få delte bilder). */
  hasUser: boolean;
  source: 'cloud' | 'server';
  isMe: boolean;
  /** Personen kontoen allerede er koblet til. */
  person?: { id: string; name?: string | null } | null;
}

export interface Place {
  city: string;
  country?: string | null;
  count: number;
  cover?: string | null;
}

export interface Thing {
  label: string;
  count: number;
  cover?: string | null;
}

export interface Camera {
  make?: string | null;
  model: string;
  count: number;
}

export interface Explore {
  people: Person[];
  places: Place[];
  things: Thing[];
  motifs?: Thing[];
  tags: Thing[];
  cameras: Camera[];
}

/** «Nylig lagt til / sett / redigert / delt» (GET /api/recent). */
export type RecentKind = 'added' | 'viewed' | 'edited' | 'shared';

export interface Folder {
  name: string;
  path: string;
  count: number;
  cover?: string | null;
}

export interface FolderView {
  path: string;
  parent: string | null;
  root: string;
  folders: Folder[];
  assets: Asset[];
}

export interface Marker {
  takenAt?: string;
  type?: AssetType;
  durationMs?: number | null;
  isFavorite?: boolean;
  id: string;
  lat: number;
  lon: number;
}

export interface Memory {
  title: string;
  yearsAgo?: number | null;
  subtitle?: string | null;
  /** «month» (Høydepunkter fra oktober), «golden» (Den gylne timen) eller tomt for «For n år siden». */
  kind?: string | null;
  assets: Asset[];
}

export interface SharedLink {
  id: string;
  key: string;
  albumId?: string | null;
  albumName?: string | null;
  assetIds?: string[];
  expiresAt?: string | null;
  allowDownload: boolean;
  hasPassword?: boolean;
  url?: string | null;
  createdAt?: string | null;
}

export interface Library {
  id: string;
  path: string;
  exclude?: string[];
  scanCron?: string | null;
  assetCount?: number | null;
}

export interface JobQueue {
  type: string;
  counts: Record<string, number>;
}

export interface ImmichOptions {
  albums: boolean;
  people: boolean;
  favorites: boolean;
  tags: boolean;
  archived: boolean;
  mode: 'link' | 'copy';
}

export interface ImmichProgress {
  status: string; // idle | running | done | error
  phase?: string | null;
  done?: number;
  total?: number;
  counts?: Record<string, number>;
  error?: string | null;
  startedAt?: string | null;
}

export interface CloudPair {
  status: string; // none | pending | paired | expired | denied
  userCode?: string | null;
  verificationUri?: string | null;
  verificationUriComplete?: string | null;
  expiresAt?: string | null;
  account?: { email?: string; name?: string } | null;
  serverId?: string | null;
  /** Koblet med nøkkel (automatisk), ikke med kode. */
  auto?: boolean;
  /** off | pairing | waiting | paired | invalid_key | error */
  autoState?: string;
  message?: string | null;
  nextRetryAt?: string | null;
  envKey?: boolean;
  keySaved?: boolean;
  remoteUrl?: string | null;
  remoteError?: string | null;
  tunnel?: string;
  pairedAt?: string | null;
  lastSyncAt?: string | null;
}

/** Hva teksten søker i: innhold (CLIP), filnavn, beskrivelse eller sti/mappe. */
export type SearchType = 'smart' | 'filename' | 'description' | 'path';

export interface SearchFilters {
  q?: string;
  searchType?: SearchType;
  /** Én eller flere person-ID-er, skilt med komma (alle må være med). */
  person?: string;
  place?: string;
  from?: string;
  to?: string;
  /** «live» = levende bilder, «screenshot» = skjermbilder. */
  type?: AssetType | 'live' | 'screenshot' | '';
  tag?: string;
  /** Kameramodellen («iPhone 16 Pro» eller «Apple iPhone 16 Pro»). */
  camera?: string;
  favorite?: boolean;
  archived?: boolean;
}
