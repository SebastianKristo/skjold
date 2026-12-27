import type {
  Kandidat,
  Album, AlbumDetail, Asset, AssetDetail, Box, CloudPair, Explore, Face, ImmichProgress, JobQueue, Library, Marker,
  Memory, Person, Place, SharedLink, Stack, Thing, User,
} from './types';

// Gjør om svar fra serveren til appens typer. Tåler både taken_at og takenAt, og at lister kommer
// som en ren liste eller pakket inn ({items: [...]}, {assets: [...]} osv.).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

// Systemalbumene fra telefonen («Recents», «Favorites», «Screenshots» …) heter det samme på engelsk uansett språk,
// og kommer inn med backup og import fra Immich. Appen viser dem med norske navn. Bare navn som er helt like
// (store og små bokstaver og mellomrom teller ikke) byttes; album du har laget selv, får stå som de er.

const NORSKE: Record<string, string> = {
  recents: 'Nylige',
  'recently added': 'Nylig lagt til',
  'recently saved': 'Nylig lagret',
  'recently deleted': 'Nylig slettet',
  'camera roll': 'Kamerarull',
  'all photos': 'Alle bilder',
  favorites: 'Favoritter',
  favourites: 'Favoritter',
  screenshots: 'Skjermbilder',
  'screen recordings': 'Skjermopptak',
  selfies: 'Selfier',
  videos: 'Videoer',
  'live photos': 'Levende bilder',
  portrait: 'Portrett',
  panoramas: 'Panoramaer',
  bursts: 'Serier',
  'slo-mo': 'Sakte film',
  'time-lapse': 'Tidsforløp',
  'long exposure': 'Lang eksponering',
  animated: 'Animerte',
  cinematic: 'Filmatisk',
  spatial: 'Romlige',
  hidden: 'Skjult',
  imports: 'Importert',
  duplicates: 'Duplikater',
  camera: 'Kamera',
  download: 'Nedlastinger',
  downloads: 'Nedlastinger',
};

/** Norsk navn på et systemalbum («Recents» → «Nylige»). Andre navn kommer tilbake uendret. */
export function albumNavn(navn: string): string {
  return NORSKE[navn.trim().toLowerCase()] ?? navn;
}

function camel(k: string) {
  return k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Første verdi som finnes, med feltnavnet skrevet med understrek eller camelCase. */
function pick(r: Raw, ...keys: string[]): Raw {
  if (!r || typeof r !== 'object') return undefined;
  for (const k of keys) {
    if (r[k] !== undefined && r[k] !== null) return r[k];
    const c = camel(k);
    if (r[c] !== undefined && r[c] !== null) return r[c];
  }
  return undefined;
}

const num = (v: Raw): number | null => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const str = (v: Raw): string | null => (v === undefined || v === null ? null : String(v));

export function list(r: Raw, ...keys: string[]): Raw[] {
  if (Array.isArray(r)) return r;
  for (const k of [...keys, 'items', 'data', 'results']) {
    if (r && Array.isArray(r[k])) return r[k];
  }
  return [];
}

export function user(r: Raw): User {
  return {
    id: String(pick(r, 'id') ?? ''),
    email: String(pick(r, 'email') ?? ''),
    name: String(pick(r, 'name') ?? pick(r, 'email') ?? ''),
    role: pick(r, 'role') === 'admin' || pick(r, 'is_admin') === true ? 'admin' : 'user',
    avatarUrl: str(pick(r, 'avatar_url')),
    skjold: pick(r, 'skjold') === true || Boolean(pick(r, 'skjold_sub')),
    skjoldSession: pick(r, 'skjold_session') === true,
    // Eldre servere sender ikke «ring». Da vises den ikke.
    ring: pick(r, 'ring') === true,
    hasPassword: typeof pick(r, 'has_password') === 'boolean' ? pick(r, 'has_password') === true : undefined,
  };
}

export function asset(r: Raw): Asset {
  const type = pick(r, 'type');
  const path = str(pick(r, 'original_name', 'original_file_name', 'file_name', 'original_path'));
  return {
    id: String(pick(r, 'id')),
    type: type === 'video' || type === 'VIDEO' ? 'video' : 'image',
    takenAt: String(pick(r, 'taken_at', 'file_created_at', 'created_at') ?? new Date(0).toISOString()),
    width: num(pick(r, 'width')),
    height: num(pick(r, 'height')),
    ...(r.treff_ms != null ? { treffMs: Number(r.treff_ms) } : {}),
    durationMs: num(pick(r, 'duration_ms')),
    isFavorite: Boolean(pick(r, 'is_favorite')),
    isArchived: Boolean(pick(r, 'is_archived')),
    isTrashed: Boolean(pick(r, 'is_trashed')),
    thumbhash: str(pick(r, 'thumbhash')),
    lat: num(pick(r, 'lat', 'latitude')),
    lon: num(pick(r, 'lon', 'lng', 'longitude')),
    city: str(pick(r, 'city')),
    country: str(pick(r, 'country')),
    fileName: path ? path.split(/[\\/]/).pop() ?? path : null,
    fileSize: num(pick(r, 'file_size', 'fileSize')),
    addedAt: str(pick(r, 'created_at', 'createdAt')),
    // Eldre servere sender bare live_photo_video_id.
    live: type !== 'video' && type !== 'VIDEO' && (pick(r, 'live') === true || Boolean(pick(r, 'live_photo_video_id'))),
    stackId: str(pick(r, 'stack_id')),
    folderId: str(pick(r, 'folder_id')),
    stackCount: num(pick(r, 'stack_count')),
  };
}

export function stack(r: Raw): Stack {
  const items = assets(pick(r, 'assets') ?? []);
  return {
    id: String(pick(r, 'id') ?? ''),
    coverAssetId: str(pick(r, 'cover_asset_id')),
    source: String(pick(r, 'source') ?? 'auto'),
    coverChosen: pick(r, 'cover_chosen') === true,
    count: num(pick(r, 'count')) ?? items.length,
    assets: items,
  };
}

export function box(r: Raw): Box | null {
  if (!r) return null;
  if (Array.isArray(r) && r.length >= 4) return [Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3])];
  const b = pick(r, 'box') ?? r;
  if (Array.isArray(b)) return box(b);
  const x1 = num(pick(b, 'x1')), y1 = num(pick(b, 'y1')), x2 = num(pick(b, 'x2')), y2 = num(pick(b, 'y2'));
  if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
  return [x1, y1, x2, y2];
}

function face(r: Raw): Face | null {
  const b = box(pick(r, 'box') ?? r);
  if (!b) return null;
  const p = pick(r, 'person');
  return {
    id: String(pick(r, 'id') ?? Math.random()),
    personId: str(pick(r, 'person_id') ?? pick(p, 'id')),
    personName: str(pick(r, 'person_name') ?? pick(p, 'name')),
    box: b,
  };
}

export function assetDetail(r: Raw): AssetDetail {
  const base = asset(r);
  const ex = pick(r, 'exif') ?? r;
  return {
    ...base,
    mimeType: str(pick(r, 'mime_type', 'mimeType')),
    description: str(pick(r, 'description')),
    exif: {
      ev: num(pick(ex, 'exposure_compensation', 'exposure_bias', 'ev')),
      make: str(pick(ex, 'camera_make', 'make')),
      model: str(pick(ex, 'camera_model', 'model')),
      lens: str(pick(ex, 'lens', 'lens_model')),
      iso: num(pick(ex, 'iso')),
      aperture: num(pick(ex, 'aperture', 'f_number')),
      shutter: str(pick(ex, 'shutter', 'exposure_time')),
      focalLength: num(pick(ex, 'focal_length')),
      fileSize: num(pick(ex, 'file_size') ?? pick(r, 'file_size')),
      timezone: str(pick(ex, 'timezone') ?? pick(r, 'timezone')),
      orientation: num(pick(ex, 'orientation') ?? pick(r, 'orientation')),
    },
    faces: list(pick(r, 'faces')).map(face).filter((f): f is Face => Boolean(f)),
    objects: list(pick(r, 'objects')).map((o: Raw) => ({ label: String(pick(o, 'label', 'label_en') ?? ''), score: num(pick(o, 'score')) ?? undefined, box: box(pick(o, 'box')) })),
    tags: list(pick(r, 'tags')).map((t: Raw) => (typeof t === 'string' ? { name: t } : { id: str(pick(t, 'id')) ?? undefined, name: String(pick(t, 'name') ?? ''), source: str(pick(t, 'source')) ?? undefined })),
    albums: list(pick(r, 'albums')).map((a: Raw) => ({ id: String(pick(a, 'id')), name: albumNavn(String(pick(a, 'name') ?? '')) })),
    liveVideo: liveVideo(pick(r, 'live_video'), base.live ? str(pick(r, 'live_photo_video_id')) : null),
    source: str(pick(r, 'source')),
    deviceId: str(pick(r, 'device_id')),
    uploadedAt: str(pick(r, 'created_at', 'uploaded_at')),
    hdr: pick(r, 'hdr') === true,
    isOwner: pick(r, 'is_owner') !== false,
    stack: stackInfo(pick(r, 'stack')),
  };
}

function stackInfo(r: Raw): AssetDetail['stack'] {
  if (!r || typeof r !== 'object' || !pick(r, 'id')) return null;
  return { id: String(pick(r, 'id')), count: num(pick(r, 'count')) ?? 0, coverAssetId: str(pick(r, 'cover_asset_id')), source: String(pick(r, 'source') ?? 'auto') };
}

function liveVideo(r: Raw, fallbackId: string | null): AssetDetail['liveVideo'] {
  if (r && typeof r === 'object') {
    return { id: String(pick(r, 'id') ?? fallbackId ?? ''), durationMs: num(pick(r, 'duration_ms')), ready: pick(r, 'ready') !== false };
  }
  // Eldre server uten live_video: anta at videoen er klar.
  return fallbackId ? { id: fallbackId, durationMs: null, ready: true } : null;
}

export function assets(r: Raw): Asset[] {
  return list(r, 'assets').map(asset);
}

export function album(r: Raw): Album {
  const members = list(pick(r, 'members'));
  return {
    id: String(pick(r, 'id')),
    // Systemalbum fra telefonen («Recents») vises med norsk navn («Nylige»).
    name: albumNavn(String(pick(r, 'name') ?? 'Uten navn')),
    description: str(pick(r, 'description')),
    coverAssetId: str(pick(r, 'cover_asset_id', 'cover')),
    count: num(pick(r, 'count', 'asset_count')) ?? list(pick(r, 'assets')).length,
    createdAt: str(pick(r, 'created_at')) ?? undefined,
    shared: Boolean(pick(r, 'shared')) || members.length > 0,
    ownerName: str(pick(r, 'owner_name')),
    role: str(pick(r, 'role')),
    updatedAt: str(pick(r, 'updated_at')),
    endDate: str(pick(r, 'end_date')),
    isPrivate: Boolean(pick(r, 'is_private')),
  };
}

export function albumDetail(r: Raw): AlbumDetail {
  const members = list(pick(r, 'members')).map((m: Raw) => ({
    userId: String(pick(m, 'user_id', 'id') ?? ''),
    name: str(pick(m, 'name')),
    email: str(pick(m, 'email')),
    avatarUrl: str(pick(m, 'avatar_url')),
    skjold: pick(m, 'skjold') === true,
    role: String(pick(m, 'role') ?? 'viewer'),
  }));
  return { ...album(r), assets: assets(pick(r, 'assets') ?? []), members };
}

export function person(r: Raw): Person {
  return {
    id: String(pick(r, 'id')),
    name: str(pick(r, 'name')),
    count: num(pick(r, 'count', 'asset_count', 'face_count')) ?? 0,
    birthDate: str(pick(r, 'birth_date')),
    isHidden: Boolean(pick(r, 'is_hidden')),
    skjold: pick(r, 'skjold_linked') ? {
      sub: str(pick(r, 'skjold_sub')),
      userId: str(pick(r, 'linked_user_id')),
      name: str(pick(r, 'skjold_name')),
      email: str(pick(r, 'skjold_email')),
      picture: str(pick(r, 'skjold_picture')),
    } : null,
    isMe: Boolean(pick(r, 'is_me')),
    sharePhotos: Boolean(pick(r, 'share_photos')),
    useAvatar: Boolean(pick(r, 'use_avatar')),
  };
}

export function kandidat(r: Raw): Kandidat {
  const p = pick(r, 'person');
  return {
    sub: str(pick(r, 'sub')),
    userId: str(pick(r, 'user_id')),
    name: String(pick(r, 'name') ?? ''),
    email: String(pick(r, 'email') ?? ''),
    picture: str(pick(r, 'picture')),
    hasUser: Boolean(pick(r, 'has_user')),
    source: pick(r, 'source') === 'cloud' ? 'cloud' : 'server',
    isMe: Boolean(pick(r, 'is_me')),
    person: p ? { id: String(pick(p, 'id')), name: str(pick(p, 'name')) } : null,
  };
}

function place(r: Raw): Place {
  return { city: String(pick(r, 'city') ?? ''), country: str(pick(r, 'country')), count: num(pick(r, 'count')) ?? 0, cover: str(pick(r, 'cover', 'cover_asset_id')) };
}

function thing(r: Raw): Thing {
  if (typeof r === 'string') return { label: r, count: 0 };
  return { label: String(pick(r, 'label', 'name') ?? ''), count: num(pick(r, 'count')) ?? 0, cover: str(pick(r, 'cover', 'cover_asset_id')) };
}

export function explore(r: Raw): Explore {
  return {
    people: list(pick(r, 'people')).map(person),
    places: list(pick(r, 'places')).map(place),
    things: list(pick(r, 'things')).map(thing),
    motifs: list(pick(r, 'motifs')).map(thing),
    tags: list(pick(r, 'tags')).map(thing),
    cameras: list(pick(r, 'cameras'))
      .map((c: Raw) => ({ make: str(pick(c, 'make', 'camera_make')), model: String(pick(c, 'model', 'camera_model') ?? ''), count: num(pick(c, 'count')) ?? 0 }))
      .filter((c) => c.model),
  };
}

export function markers(r: Raw): Marker[] {
  return list(r, 'markers')
    .map((m: Raw): Marker => ({
      id: String(pick(m, 'id')), lat: Number(pick(m, 'lat', 'latitude')), lon: Number(pick(m, 'lon', 'lng', 'longitude')),
      takenAt: str(pick(m, 'taken_at')) ?? undefined, durationMs: num(pick(m, 'duration_ms')),
      type: pick(m, 'type') === 'video' ? 'video' : 'image', isFavorite: Boolean(pick(m, 'is_favorite')),
    }))
    .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lon));
}

export function memories(r: Raw): Memory[] {
  return list(r, 'memories')
    .map((m: Raw) => ({ title: String(pick(m, 'title') ?? 'Minner'), yearsAgo: num(pick(m, 'years_ago')), subtitle: str(pick(m, 'subtitle')), kind: str(pick(m, 'kind')), assets: assets(pick(m, 'assets') ?? []) }))
    .filter((m) => m.assets.length > 0);
}

export function sharedLink(r: Raw): SharedLink {
  const ids = pick(r, 'asset_ids');
  return {
    id: String(pick(r, 'id')),
    key: String(pick(r, 'key') ?? ''),
    albumId: str(pick(r, 'album_id')),
    albumName: ((n) => (n ? albumNavn(n) : n))(str(pick(r, 'album_name') ?? pick(pick(r, 'album'), 'name'))),
    assetIds: Array.isArray(ids) ? ids.map(String) : [],
    expiresAt: str(pick(r, 'expires_at')),
    allowDownload: pick(r, 'allow_download') !== false,
    hasPassword: Boolean(pick(r, 'has_password', 'password')),
    url: str(pick(r, 'url')),
    createdAt: str(pick(r, 'created_at')),
  };
}

export function library(r: Raw): Library {
  const ex = pick(r, 'exclude');
  return {
    id: String(pick(r, 'id')),
    path: String(pick(r, 'path') ?? ''),
    exclude: Array.isArray(ex) ? ex.map(String) : typeof ex === 'string' && ex ? ex.split(',').map((s) => s.trim()) : [],
    scanCron: str(pick(r, 'scan_cron')),
    assetCount: num(pick(r, 'asset_count', 'count')),
  };
}

/** Jobbstatus: enten {thumbs: {waiting, active, …}} eller [{type, waiting, …}]. */
export function jobs(r: Raw): JobQueue[] {
  const counts = (o: Raw) => {
    const c: Record<string, number> = {};
    const src = pick(o, 'counts') ?? o;
    for (const [k, v] of Object.entries(src ?? {})) if (typeof v === 'number') c[k] = v;
    return c;
  };
  if (Array.isArray(r) || Array.isArray(r?.jobs) || Array.isArray(r?.queues)) {
    return list(r, 'jobs', 'queues').map((o: Raw) => ({ type: String(pick(o, 'type', 'name')), counts: counts(o) }));
  }
  const src = r?.jobs ?? r?.queues ?? r ?? {};
  return Object.entries(src).map(([type, o]) => ({ type, counts: counts(o) }));
}

const IMPORT_COUNTS = ['imported', 'linked', 'copied', 'existing', 'skipped', 'failed', 'albums', 'people', 'faces'];

export function immichProgress(r: Raw): ImmichProgress {
  let c = pick(r, 'counts');
  if (!c) {
    // Serveren sender tallene rett i svaret: {imported, linked, albums, people, …}
    const o: Record<string, number> = {};
    for (const k of IMPORT_COUNTS) if (typeof r?.[k] === 'number' && r[k] > 0) o[k] = r[k];
    c = Object.keys(o).length ? o : null;
  }
  const errs = pick(r, 'errors');
  const state = String(pick(r, 'status', 'state') ?? 'idle');
  return {
    status: state === 'failed' ? 'error' : state,
    phase: str(pick(r, 'phase', 'step')),
    done: num(pick(r, 'done', 'processed')) ?? undefined,
    total: num(pick(r, 'total')) ?? undefined,
    counts: c && typeof c === 'object' ? (c as Record<string, number>) : undefined,
    error: str(pick(r, 'error')) ?? (Array.isArray(errs) && errs.length ? String(typeof errs[0] === 'string' ? errs[0] : errs[0]?.message ?? errs[0]?.error ?? '') || null : null),
    startedAt: str(pick(r, 'started_at')),
  };
}

export function cloudPair(r: Raw): CloudPair {
  const acc = pick(r, 'account');
  const paired = pick(r, 'paired');
  let status = String(pick(r, 'status', 'state') ?? (pick(r, 'user_code') ? 'pending' : 'none'));
  // Serveren sier «paired: true» også når en ny kobling ikke er startet.
  if (paired === true && status !== 'pending') status = 'paired';
  return {
    status,
    userCode: str(pick(r, 'user_code', 'code')),
    verificationUri: str(pick(r, 'verification_uri')),
    verificationUriComplete: str(pick(r, 'verification_uri_complete')),
    expiresAt: str(pick(r, 'expires_at')),
    account: acc ? { email: str(pick(acc, 'email')) ?? undefined, name: str(pick(acc, 'name')) ?? undefined } : null,
    serverId: str(pick(r, 'server_id')),
    auto: pick(r, 'auto') === true,
    autoState: str(pick(r, 'auto_state')) ?? undefined,
    message: str(pick(r, 'message')),
    nextRetryAt: str(pick(r, 'next_retry_at')),
    envKey: pick(r, 'env_key') === true,
    keySaved: pick(r, 'key_saved') === true,
    remoteUrl: str(pick(r, 'remote_url')),
    remoteError: str(pick(r, 'remote_error')),
    tunnel: str(pick(r, 'tunnel')) ?? undefined,
    pairedAt: str(pick(r, 'paired_at')),
    lastSyncAt: str(pick(r, 'last_sync_at')),
  };
}
