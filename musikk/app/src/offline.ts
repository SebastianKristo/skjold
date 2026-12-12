/**
 * Offline-lytting på mobil: sanger, album og spillelister lastes ned til telefonen.
 *
 * Alt ligger i Dokumenter/offline/: lydfilene, omslagene og manifest.json, som husker hva som er lastet ned.
 * Filnavn (ikke hele stier) lagres, siden iOS kan flytte appens mappe ved oppdateringer.
 * En sang slettes først når ingen nedlastet samling bruker den lenger, og den ikke er lastet ned alene.
 */
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { Album, Lyrics, Playlist, Track } from './types';

/** Nedlasting finnes bare i mobilappen (ikke på web). */
export const OFFLINE_SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

type FS = typeof import('expo-file-system');
// Lastes bare på mobil, så web-bygget slipper modulen.
const fs: FS | null = OFFLINE_SUPPORTED ? (require('expo-file-system') as FS) : null;

export type CollectionKind = 'album' | 'playlist';

export interface OfflineTrack {
  track: Track;
  file?: string; // filnavn i offline/tracks når ferdig
  bytes?: number;
  single?: boolean; // lastet ned for seg selv (ikke bare som del av en samling)
  addedAt: string;
}

export interface OfflineCollection {
  kind: CollectionKind;
  id: string;
  name: string;
  subtitle?: string;
  coverId?: string;
  trackIds: string[];
  addedAt: string;
}

interface Manifest {
  tracks: Record<string, OfflineTrack>;
  collections: Record<string, OfflineCollection>;
  covers: Record<string, string>; // coverId → filnavn
  lyrics?: Record<string, Lyrics | null>; // trackId → tekst (så den vises uten nett)
  /** Nedlastingskvalitet: 0 = originalfilen, ellers mp3 i denne bitraten (kbps). */
  quality?: number;
}

/** Valgene for nedlastingskvalitet, med omtrentlig plass per minutt musikk. */
export const QUALITIES: { kbps: number; label: string; hint: string; mbPerMin: number }[] = [
  { kbps: 0, label: 'Original', hint: 'Som på serveren (FLAC kan bli store)', mbPerMin: 6 },
  { kbps: 320, label: 'Høy', hint: 'MP3 320 kbps', mbPerMin: 2.4 },
  { kbps: 192, label: 'Normal', hint: 'MP3 192 kbps', mbPerMin: 1.44 },
  { kbps: 128, label: 'Sparing', hint: 'MP3 128 kbps', mbPerMin: 0.96 },
];

const empty = (): Manifest => ({ tracks: {}, collections: {}, covers: {} });
let manifest: Manifest = empty();
let version = 0;
let loaded = false;
const listeners = new Set<() => void>();
/** Sanger som venter eller lastes ned nå, med fremdrift 0–1. */
const progress = new Map<string, number>();
const failed = new Set<string>();

const key = (kind: CollectionKind, id: string) => `${kind}:${id}`;

function dirs() {
  const root = new fs!.Directory(fs!.Paths.document, 'offline');
  const tracks = new fs!.Directory(root, 'tracks');
  const covers = new fs!.Directory(root, 'covers');
  for (const d of [root, tracks, covers]) if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return { root, tracks, covers, manifest: new fs!.File(root, 'manifest.json') };
}

function emit() {
  version++;
  for (const l of listeners) l();
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  emit();
  if (!fs) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      dirs().manifest.write(JSON.stringify(utenNokler(manifest)));
    } catch {
      // full disk o.l.: prøver igjen ved neste endring
    }
  }, 300);
}

/**
 * Manifestet ligger i en vanlig fil (utenfor nøkkelringen): ta innloggingsnøkkelen ut av adressene først.
 * Den legges til igjen når sangen lastes ned (api.fresh).
 */
function utenNokler(m: Manifest): Manifest {
  const tracks: Record<string, OfflineTrack> = {};
  for (const [id, t] of Object.entries(m.tracks)) tracks[id] = t.track.url ? { ...t, track: { ...t.track, url: api.stripToken(t.track.url) } } : t;
  return { ...m, tracks };
}

/** Les manifestet fra disk. Kalles ved oppstart; trygg å kalle flere ganger. */
export function loadOffline() {
  if (loaded || !fs) return;
  loaded = true;
  try {
    const f = dirs().manifest;
    if (f.exists) manifest = { ...empty(), ...JSON.parse(f.textSync()) };
  } catch {
    manifest = empty();
  }
  emit();
  // Fullfør det som ble avbrutt sist appen var åpen.
  for (const [id, t] of Object.entries(manifest.tracks)) if (!t.file) enqueue(id);
}

// ---------- kø ----------
const queue: string[] = [];
let running = 0;
const PARALLEL = 2;

function enqueue(trackId: string) {
  if (progress.has(trackId)) return;
  failed.delete(trackId);
  progress.set(trackId, 0);
  queue.push(trackId);
  pump();
}

function pump() {
  while (running < PARALLEL && queue.length) {
    const id = queue.shift()!;
    running++;
    downloadOne(id).finally(() => {
      running--;
      progress.delete(id);
      emit();
      pump();
    });
  }
  emit();
}

async function downloadOne(trackId: string) {
  const entry = manifest.tracks[trackId];
  if (!entry || entry.file || !fs) return;
  const { tracks } = dirs();
  try {
    // Podkast-episoder lastes rett fra utgiveren.
    const q = manifest.quality ?? 0;
    // Adressen i manifestet har ingen (eller en gammel) nøkkel, og kan peke på den andre adressen (lokal/ekstern).
    const url = entry.track.url ? api.fresh(entry.track.url) : q ? `${api.streamUrl(trackId, q)}&format=mp3&dl=1` : `${api.streamUrl(trackId)}&dl=1`;
    // Transkodede filer har ofte ukjent størrelse: anslå ut fra lengden og bitraten.
    const estimate = q && entry.track.durationMs ? (entry.track.durationMs / 1000) * q * 125 : 0;
    const tmp = new fs.Directory(fs.Paths.cache, `klang-dl-${hash(trackId)}`);
    if (tmp.exists) tmp.delete();
    tmp.create({ intermediates: true });
    const task = fs.File.createDownloadTask(url, tmp, {
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : estimate;
        if (total > 0) {
          progress.set(trackId, Math.min(0.99, bytesWritten / total));
          throttledEmit();
        }
      },
    });
    const got = await task.downloadAsync();
    if (!got) throw new Error('avbrutt');
    const file = new fs.File(tracks, got.name);
    if (file.exists) file.delete();
    got.move(file);
    try { tmp.delete(); } catch { /* tom mappe */ }
    // Ble den fjernet mens den lastet ned?
    if (!manifest.tracks[trackId]) {
      file.delete();
      return;
    }
    manifest.tracks[trackId] = { ...manifest.tracks[trackId], file: file.name, bytes: file.size ?? undefined };
    await downloadCover(entry.track.coverId);
    const lyr = entry.track.podcast ? undefined : await api.lyrics(entry.track).then((r) => r.lyrics, () => undefined);
    if (lyr !== undefined) manifest.lyrics = { ...manifest.lyrics, [trackId]: lyr };
    save();
  } catch {
    failed.add(trackId);
  }
}

let emitTimer: ReturnType<typeof setTimeout> | null = null;
function throttledEmit() {
  if (emitTimer) return;
  emitTimer = setTimeout(() => {
    emitTimer = null;
    emit();
  }, 250);
}

async function downloadCover(coverId?: string | null) {
  if (!coverId || manifest.covers[coverId] || !fs) return;
  const url = api.coverUrl(coverId, 600);
  if (!url) return;
  try {
    const name = `c-${hash(coverId)}.img`;
    const dest = new fs.File(dirs().covers, name);
    await fs.File.downloadFileAsync(url, dest, { idempotent: true });
    manifest.covers[coverId] = name;
  } catch {
    // omslaget er ikke viktig nok til å stoppe noe
  }
}

/** Kort, stabil nøkkel for filnavn (ikke kryptografisk). */
function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36) + s.length.toString(36);
}

function addTracks(list: Track[], single: boolean) {
  const now = new Date().toISOString();
  for (const t of list) {
    const cur = manifest.tracks[t.id];
    manifest.tracks[t.id] = cur
      ? { ...cur, track: { ...cur.track, ...t }, single: cur.single || single }
      : { track: t, single, addedAt: now };
    if (!manifest.tracks[t.id].file) enqueue(t.id);
  }
}

/** Fjern sanger som ingen lenger trenger, og filene deres. */
function collectGarbage() {
  const used = new Set<string>();
  for (const c of Object.values(manifest.collections)) c.trackIds.forEach((id) => used.add(id));
  const { tracks, covers } = dirs();
  for (const [id, t] of Object.entries(manifest.tracks)) {
    if (t.single || used.has(id)) continue;
    if (t.file) {
      try { new fs!.File(tracks, t.file).delete(); } catch { /* finnes ikke */ }
    }
    delete manifest.tracks[id];
    if (manifest.lyrics) delete manifest.lyrics[id];
  }
  const usedCovers = new Set<string>();
  for (const t of Object.values(manifest.tracks)) if (t.track.coverId) usedCovers.add(t.track.coverId);
  for (const c of Object.values(manifest.collections)) if (c.coverId) usedCovers.add(c.coverId);
  for (const [cid, name] of Object.entries(manifest.covers)) {
    if (usedCovers.has(cid)) continue;
    try { new fs!.File(covers, name).delete(); } catch { /* finnes ikke */ }
    delete manifest.covers[cid];
  }
}

// ---------- offentlig API ----------
export const offline = {
  /** Last ned et album eller en spilleliste. Kalles igjen for å synke nye sanger i en spilleliste. */
  saveCollection(kind: CollectionKind, info: Album | Playlist, tracks: Track[]) {
    if (!fs) return;
    loadOffline();
    const name = 'title' in info ? info.title : info.name;
    const subtitle = 'artist' in info ? info.artist : `${tracks.length} sanger`;
    const prev = manifest.collections[key(kind, info.id)];
    manifest.collections[key(kind, info.id)] = {
      kind, id: info.id, name, subtitle, coverId: info.coverId ?? tracks[0]?.coverId,
      trackIds: tracks.map((t) => t.id), addedAt: prev?.addedAt ?? new Date().toISOString(),
    };
    addTracks(tracks, false);
    if (prev) collectGarbage(); // sanger som er fjernet fra spillelisten
    void downloadCover(info.coverId);
    save();
  },

  /** Hold en nedlastet spilleliste i takt med serveren (kalles når siden åpnes på nett). */
  syncCollection(kind: CollectionKind, info: Album | Playlist, tracks: Track[]) {
    if (!fs || !manifest.collections[key(kind, info.id)]) return;
    const cur = manifest.collections[key(kind, info.id)].trackIds.join('|');
    if (cur !== tracks.map((t) => t.id).join('|')) offline.saveCollection(kind, info, tracks);
  },

  removeCollection(kind: CollectionKind, id: string) {
    if (!fs) return;
    delete manifest.collections[key(kind, id)];
    collectGarbage();
    save();
  },

  saveTracks(list: Track[]) {
    if (!fs) return;
    loadOffline();
    addTracks(list, true);
    save();
  },

  removeTrack(id: string) {
    if (!fs || !manifest.tracks[id]) return;
    manifest.tracks[id] = { ...manifest.tracks[id], single: false };
    collectGarbage();
    save();
  },

  removeAll() {
    if (!fs) return;
    // Sangene som ventet i køen, må også ut av fremdriften. Ellers står de som «lastes ned» for alltid
    // og kan ikke lastes ned igjen før appen startes på nytt (enqueue hopper over det som er i fremdriften).
    for (const id of queue) progress.delete(id);
    queue.length = 0;
    failed.clear();
    try { dirs().root.delete(); } catch { /* allerede borte */ }
    manifest = empty();
    save();
  },

  retryFailed() {
    for (const id of [...failed]) enqueue(id);
  },

  /** Lokal fil for en sang, hvis den er ferdig nedlastet. */
  localUri(trackId: string): string | undefined {
    const f = manifest.tracks[trackId]?.file;
    if (!f || !fs) return undefined;
    return new fs.File(fs.Paths.document, 'offline', 'tracks', f).uri;
  },

  localCover(coverId?: string | null): string | undefined {
    const f = coverId ? manifest.covers[coverId] : undefined;
    if (!f || !fs) return undefined;
    return new fs.File(fs.Paths.document, 'offline', 'covers', f).uri;
  },

  /** Sangteksten som ble lagret sammen med nedlastingen. */
  lyrics(trackId: string): Lyrics | null | undefined {
    return manifest.lyrics?.[trackId];
  },

  isDownloaded(trackId: string) {
    return Boolean(manifest.tracks[trackId]?.file);
  },

  /** Status for en samling: null = ikke lastet ned. */
  collectionStatus(kind: CollectionKind, id: string): { done: number; total: number; progress: number; failed: number } | null {
    const c = manifest.collections[key(kind, id)];
    if (!c) return null;
    let done = 0;
    let partial = 0;
    let bad = 0;
    for (const tid of c.trackIds) {
      if (manifest.tracks[tid]?.file) done++;
      else {
        partial += progress.get(tid) ?? 0;
        if (failed.has(tid)) bad++;
      }
    }
    const total = c.trackIds.length || 1;
    return { done, total: c.trackIds.length, progress: (done + partial) / total, failed: bad };
  },

  trackStatus(trackId: string): 'done' | 'downloading' | 'failed' | null {
    if (manifest.tracks[trackId]?.file) return 'done';
    if (progress.has(trackId)) return 'downloading';
    if (failed.has(trackId)) return 'failed';
    return null;
  },

  collections(): OfflineCollection[] {
    return Object.values(manifest.collections).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  },

  collection(kind: CollectionKind, id: string) {
    const c = manifest.collections[key(kind, id)];
    if (!c) return null;
    return { ...c, tracks: c.trackIds.map((tid) => manifest.tracks[tid]?.track).filter((t): t is Track => Boolean(t)) };
  },

  /** Alle ferdig nedlastede sanger, nyeste først. */
  tracks(): Track[] {
    return Object.values(manifest.tracks)
      .filter((t) => t.file)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map((t) => t.track);
  },

  quality(): number {
    return manifest.quality ?? 0;
  },

  setQuality(kbps: number) {
    loadOffline();
    manifest.quality = kbps;
    save();
  },

  /** Plassen et album eller en spilleliste tar på telefonen. */
  collectionBytes(kind: CollectionKind, id: string): number {
    const c = manifest.collections[key(kind, id)];
    return c ? c.trackIds.reduce((n, tid) => n + (manifest.tracks[tid]?.bytes ?? 0), 0) : 0;
  },

  usage() {
    let bytes = 0;
    let count = 0;
    for (const t of Object.values(manifest.tracks)) if (t.file) { bytes += t.bytes ?? 0; count++; }
    return { bytes, count, pending: progress.size, failed: failed.size, free: fs ? fs.Paths.availableDiskSpace : 0 };
  },
};

export function subscribeOffline(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Gjør at komponenten tegnes på nytt når nedlastinger endrer seg. */
export function useOffline() {
  loadOffline();
  useSyncExternalStore(subscribeOffline, () => version, () => version);
  return offline;
}

export function formatBytes(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.round(n / 1e3)} kB`;
}
