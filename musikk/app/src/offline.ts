/**
 * Offline-lytting på mobil: sanger, album og spillelister lastes ned til telefonen.
 *
 * Alt ligger i Dokumenter/offline/: lydfilene, omslagene og manifest.json, som husker hva som er lastet ned.
 * Filnavn (ikke hele stier) lagres, siden iOS kan flytte appens mappe ved oppdateringer.
 * En sang slettes først når ingen nedlastet samling bruker den lenger, og den ikke er lastet ned alene.
 */
import * as Network from 'expo-network';
import { beholdUtvalg, lesHistorikk, smartUtvalg, type Periode } from './smartUtvalg';
import { AppState, Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { ytDirekte } from './ytDirekteValg';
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
  wifiEier?: string;
  single?: boolean; // lastet ned for seg selv (ikke bare som del av en samling)
  addedAt: string;
}

export interface OfflineCollection {
  eier?: string;
  kind: CollectionKind;
  id: string;
  name: string;
  subtitle?: string;
  coverId?: string;
  trackIds: string[];
  addedAt: string;
}

interface Manifest {
  smart?: { periode: Periode; antall: number; eier: string; valg: string[]; ids: string[]; skjult: string[] };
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
  saveTimer = setTimeout(skrivManifest, 300);
}

function skrivManifest() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    dirs().manifest.write(JSON.stringify(utenNokler(manifest)));
  } catch {
    // full disk o.l.: prøver igjen ved neste endring
  }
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
  if (!fs || loaded) return;
  loaded = true;
  try {
    const f = dirs().manifest;
    if (f.exists) manifest = { ...empty(), ...JSON.parse(f.textSync()) };
  } catch {
    manifest = empty();
  }
  folgEier();
  api.subscribe(folgEier);
  emit();
}

function gjenopptaManuelle() {
  // Bakgrunnsjobben skal aldri starte manuelle nedlastinger.
  for (const [id, t] of Object.entries(manifest.tracks)) if (!t.file && !t.wifiEier) enqueue(id);
}

// Automatiske jobber er adskilt fra eksplisitte nedlastinger, også etter omstart.
let wifi = false;
let synker = false;
let siste = 0;
let runde = 0;
let melding = 'Venter på Wi-Fi';
const aktive = new Map<string, AbortController>();
const plassNok = () => fs && fs.Paths.availableDiskSpace >= 512 * 1024 * 1024;
const eier = () => api.loggedIn && api.user ? hash(api.externalUrl || api.localUrl || api.serverUrl) + ':' + api.user.id : '';
/** Endrer du adressen til samme server, følger nedlastingene med. Ellers slutter listene å synke. */
let sist = { token: '', bruker: 0 as unknown, eier: '' };
function folgEier() {
  const na = { token: api.token, bruker: api.user?.id, eier: eier() };
  const fra = sist.eier;
  const samme = Boolean(fra && na.eier && fra !== na.eier && sist.token === na.token && sist.bruker === na.bruker);
  sist = na;
  if (!samme) return;
  if (manifest.smart?.eier === fra) manifest.smart.eier = na.eier;
  for (const c of Object.values(manifest.collections)) if (c.eier === fra) c.eier = na.eier;
  for (const t of Object.values(manifest.tracks)) if (t.wifiEier === fra) t.wifiEier = na.eier;
  save();
}
let bakgrunn = false;
const iForgrunn = () => AppState.currentState === 'active';
const kanHente = () => wifi && Boolean(eier()) && (iForgrunn() || bakgrunn);
const paWifi = (s: Network.NetworkState) => s.type === Network.NetworkStateType.WIFI && s.isConnected;

export function trengerBakgrunn() {
  const bruker = eier();
  return Boolean(bruker && (manifest.smart?.eier === bruker ||
    Object.values(manifest.collections).some(c => c.kind === 'playlist' && (!c.eier || c.eier === bruker))));
}

// Vent på både metadata og filer. Ved avbrudd lagres ferdige spor før systemet fryser appen.
export async function bakgrunnssynk(signal: AbortSignal) {
  if (!fs || bakgrunn || iForgrunn() || signal.aborted || !paWifi(await Network.getNetworkStateAsync())) return;
  if (signal.aborted) return;
  if (!api.ready) await api.load();
  if (!eier() || bakgrunn || iForgrunn() || signal.aborted) return;
  loadOffline();
  if (!trengerBakgrunn()) return;
  const bruker = eier();
  bakgrunn = true;
  let ferdig!: () => void;
  const avsluttet = new Promise<void>(resolve => { ferdig = resolve; });
  const stopp = () => {
    if (!bakgrunn) return;
    bakgrunn = false;
    if (!iForgrunn()) stoppAutomatisk();
    skrivManifest();
    ferdig();
  };
  const nett = Network.addNetworkStateListener(s => { if (!paWifi(s)) stopp(); });
  const app = AppState.addEventListener('change', status => { if (status === 'active') stopp(); });
  signal.addEventListener('abort', stopp);
  let fjern: (() => void) | undefined;
  try {
    await Promise.race([api.pickAddress(), avsluttet]);
    if (!bakgrunn) return;
    const state = await Network.getNetworkStateAsync();
    if (!bakgrunn || bruker !== eier() || !paWifi(state)) return;
    wifi = true;
    await Promise.race([oppdater(true), avsluttet]);
    if (!bakgrunn) return;
    const sjekk = () => {
      if (!synker && !aktive.size && !queue.some(id => manifest.tracks[id]?.wifiEier)) ferdig();
    };
    fjern = subscribeOffline(sjekk);
    sjekk();
    await avsluttet;
  } finally {
    fjern?.();
    signal.removeEventListener('abort', stopp);
    nett.remove();
    app.remove();
    stopp();
  }
}

function stoppAutomatisk() {
  runde++;
  synker = false;
  wifi = false;
  siste = 0;
  for (const controller of aktive.values()) controller.abort();
  melding = 'Venter på Wi-Fi';
  emit();
}

function ryddUtvalg() {
  const smart = manifest.smart;
  if (!smart) return;
  const ids = beholdUtvalg(smart.valg, smart.ids, id => Boolean(manifest.tracks[id]?.file));
  if (ids.length === smart.ids.length) return;
  smart.ids = ids;
  collectGarbage();
}

async function oppdater(force = false) {
  if (!fs || synker || !kanHente() || (!force && Date.now() - siste < 30 * 60_000)) return;
  const bruker = eier();
  const lister = Object.values(manifest.collections).filter(c => c.kind === 'playlist' && (!c.eier || c.eier === bruker));
  const smart = manifest.smart?.eier === bruker ? manifest.smart : undefined;
  if (!lister.length && !smart) { melding = 'Klar på Wi-Fi'; emit(); return; }
  const nr = ++runde;
  const aktiv = () => nr === runde && kanHente() && eier() === bruker;
  synker = true;
  melding = 'Oppdaterer på Wi-Fi …';
  emit();
  let feil = false;
  try {
    for (const liste of lister) {
      if (!aktiv()) return;
      try {
        const p = await api.playlist(liste.id);
        if (!aktiv()) return;
        if (manifest.collections[key('playlist', liste.id)] !== liste || p.id !== liste.id || !Array.isArray(p.tracks)) continue;
        if (p.trackCount && p.tracks.length < p.trackCount) { feil = true; continue; }
        if (liste.eier && liste.name === p.name && liste.trackIds.length === p.tracks.length &&
          p.tracks.every((t, i) => liste.trackIds[i] === t.id && manifest.tracks[t.id]?.file)) continue;
        offline.saveCollection('playlist', p, p.tracks, true);
      } catch { feil = true; }
    }
    if (smart && aktiv()) {
      const historikk = await lesHistorikk(api.history, smart.periode, aktiv);
      if (!aktiv() || smart !== manifest.smart) return;
      const festet = new Set(Object.keys(manifest.tracks).filter(id => manifest.tracks[id].single));
      for (const c of Object.values(manifest.collections)) c.trackIds.forEach(id => festet.add(id));
      smart.skjult.forEach(id => festet.add(id));
      const spor = smartUtvalg(historikk, smart.periode, smart.antall, festet);
      smart.valg = spor.map(t => t.id);
      smart.ids = beholdUtvalg(smart.valg, smart.ids, id => Boolean(manifest.tracks[id]?.file));
      addTracks(spor, false, true);
      collectGarbage();
      save();
    }
    if (aktiv()) {
      siste = Date.now();
      melding = !plassNok() ? 'Lite plass · frigjør minst 512 MB' : feil ? 'Kunne ikke hente alle listene' :
        smart && !smart.valg.length ? 'Ingen nye spor fra lyttehistorikken' : 'Sist sjekket ' + new Date().toLocaleTimeString('nb-NO', {hour:'2-digit', minute:'2-digit'});
    }
  } catch {
    if (aktiv()) melding = 'Kunne ikke hente historikken. Prøver igjen senere.';
  } finally {
    if (nr === runde) { synker = false; emit(); }
  }
}

let bekreftNett: ((tving?: boolean) => void) | undefined;

export function startSmartSync() {
  if (!fs) return;
  loadOffline();
  if (iForgrunn()) gjenopptaManuelle();
  let sjekk = 0;
  const nett = (state: Network.NetworkState, tving = false) => {
    sjekk++;
    if (!iForgrunn()) return;
    if (!paWifi(state)) return stoppAutomatisk();
    wifi = true;
    void oppdater(tving);
  };
  const sjekkNett = (tving = false) => {
    if (!iForgrunn()) return;
    const id = ++sjekk;
    void Network.getNetworkStateAsync().then(s => { if (id === sjekk) nett(s, tving); }, () => { if (id === sjekk) stoppAutomatisk(); });
  };
  bekreftNett = sjekkNett;
  const abonnement = Network.addNetworkStateListener(s => nett(s));
  const app = AppState.addEventListener('change', status => {
    if (status === 'active') { gjenopptaManuelle(); sjekkNett(); }
    else if (!bakgrunn) { sjekk++; stoppAutomatisk(); }
  });
  // En VPN kan skjule byttet. Sjekk lokalt mens vi venter, uten å hente
  // historikk eller spillelister oftere enn før på stabilt Wi-Fi.
  const timer = setInterval(() => {
    if (trengerBakgrunn() && (!wifi || aktive.size || Date.now() - siste >= 30 * 60_000)) sjekkNett();
  }, 15_000);
  sjekkNett();
  return () => {
    if (bekreftNett === sjekkNett) bekreftNett = undefined;
    sjekk++;
    abonnement.remove();
    app.remove();
    clearInterval(timer);
    stoppAutomatisk();
  };
}

// ---------- kø ----------
const queue: string[] = [];
let running = 0;
const PARALLEL = 2;

function enqueue(trackId: string) {
  const t = manifest.tracks[trackId];
  if (!t || progress.has(trackId) || (t.wifiEier && (!kanHente() || t.wifiEier !== eier() || !plassNok()))) return;
  failed.delete(trackId);
  progress.set(trackId, 0);
  queue.push(trackId);
  pump();
}

function pump() {
  while (running < PARALLEL && queue.length) {
    const id = queue.shift()!;
    const t = manifest.tracks[id];
    if (!t || (t.wifiEier && (!kanHente() || t.wifiEier !== eier()))) {
      progress.delete(id);
      continue;
    }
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
  const auto = entry.wifiEier;
  if (bakgrunn && !auto) return;
  if (auto && (!kanHente() || eier() !== auto)) return;
  if (auto && !plassNok()) { melding = 'Lite plass · behold 512 MB ledig'; return; }
  const controller = new AbortController();
  if (auto) aktive.set(trackId, controller);
  try {
    if (auto) {
      const nett = await Network.getNetworkStateAsync();
      if (controller.signal.aborted) return;
      if (!paWifi(nett)) { stoppAutomatisk(); return; }
      if (!kanHente() || eier() !== auto) return;
    }
    const { tracks } = dirs();
    // Podkast-episoder lastes rett fra utgiveren.
    const q = manifest.quality ?? 0;
    // Adressen i manifestet har ingen (eller en gammel) nøkkel, og kan peke på den andre adressen (lokal/ekstern).
    await api.finnLyd(entry.track.url);
    // Uten server lagrer telefonen lyden selv.
    const fil = api.lokal && trackId.startsWith('youtube:') ? await ytDirekte.fil(trackId) : null;
    if (api.lokal && !fil && !entry.track.url) throw new Error('ingen fil');
    const url = fil ? fil.uri : entry.track.url ? api.fresh(entry.track.url) : q ? `${api.streamUrl(trackId, q)}&format=mp3&dl=1` : `${api.streamUrl(trackId)}&dl=1`;
    // Transkodede filer har ofte ukjent størrelse: anslå ut fra lengden og bitraten.
    const estimate = q && entry.track.durationMs ? (entry.track.durationMs / 1000) * q * 125 : 0;
    const tmp = new fs.Directory(fs.Paths.cache, `klang-dl-${hash(trackId)}`);
    if (tmp.exists) tmp.delete();
    tmp.create({ intermediates: true });
    const task = fs.File.createDownloadTask(url, tmp, {
      signal: controller.signal,
      ...(fil ? { headers: fil.headers } : null),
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
    // Radioprogrammer fra NRK er ikke én fil, bare en liste over biter. Den kan ikke spilles uten nett.
    if (api.lokal && (/\.m3u8/i.test(url) || !got.size)) { tmp.delete(); throw new Error('kan ikke lagres'); }
    if (controller.signal.aborted || !manifest.tracks[trackId]) { tmp.delete(); return; }
    // Filnavnet fra YouTube mangler endelse, og uten den kjenner ikke iPhone igjen lyden.
    const file = new fs.File(tracks, hash(trackId) + (fil ? '.m4a' : '-' + got.name.slice(-160)));
    if (file.exists) file.delete();
    got.move(file);
    try { tmp.delete(); } catch { /* tom mappe */ }
    // Ble den fjernet mens den lastet ned?
    if (!manifest.tracks[trackId]) {
      file.delete();
      return;
    }
    manifest.tracks[trackId] = { ...manifest.tracks[trackId], file: file.name, bytes: file.size ?? undefined };
    ryddUtvalg();
    save();
    if (auto && (!kanHente() || auto !== eier())) return;
    await downloadCover(entry.track.coverId, controller.signal);
    if (controller.signal.aborted || !manifest.tracks[trackId]) return;
    const lyr = entry.track.podcast ? undefined : await api.lyrics(entry.track).then((r) => r.lyrics, () => undefined);
    if (lyr !== undefined) manifest.lyrics = { ...manifest.lyrics, [trackId]: lyr };
    save();
  } catch {
    if (!controller.signal.aborted && manifest.tracks[trackId]) failed.add(trackId);
  } finally {
    aktive.delete(trackId);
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

async function downloadCover(coverId?: string | null, signal?: AbortSignal) {
  if (!coverId || manifest.covers[coverId] || !fs) return;
  const url = api.coverUrl(coverId, 600);
  if (!url) return;
  try {
    const name = `c-${hash(coverId)}.img`;
    const dest = new fs.File(dirs().covers, name);
    await fs.File.downloadFileAsync(url, dest, { idempotent: true, signal });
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

function addTracks(list: Track[], single: boolean, auto = false) {
  const now = new Date().toISOString();
  for (const sang of list) {
    // Nøkkelen skal ikke ligge i manifestet, heller ikke etter et adressebytte.
    const t = sang.url ? { ...sang, url: api.stripToken(sang.url) } : sang;
    const cur = manifest.tracks[t.id];
    manifest.tracks[t.id] = cur
      ? { ...cur, track: { ...cur.track, ...t }, single: cur.single || single }
      : { track: t, single, addedAt: now };
    const entry = manifest.tracks[t.id];
    if (!auto) delete entry.wifiEier;
    else if (!cur || (bakgrunn && !entry.file && !entry.single && !entry.wifiEier)) entry.wifiEier = eier();
    if (!entry.file) enqueue(t.id);
  }
}

/** Fjern sanger som ingen lenger trenger, og filene deres. */
function collectGarbage() {
  const used = new Set<string>(manifest.smart?.ids);
  for (const c of Object.values(manifest.collections)) c.trackIds.forEach((id) => used.add(id));
  const { tracks, covers } = dirs();
  for (const [id, t] of Object.entries(manifest.tracks)) {
    if (t.single || used.has(id)) continue;
    if (t.file) {
      try { new fs!.File(tracks, t.file).delete(); } catch { /* finnes ikke */ }
    }
    aktive.get(id)?.abort();
    failed.delete(id);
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
  automatisk(id: string) {
    return manifest.smart?.eier === eier() && manifest.smart.ids.includes(id) && !manifest.tracks[id]?.single;
  },
  smartSpor() {
    const ids = manifest.smart?.eier === eier() ? manifest.smart.ids : [];
    return ids.filter(id => manifest.tracks[id]?.file).map(id => manifest.tracks[id].track);
  },
  smartStatus() {
    const aktiv = manifest.smart?.eier === eier() ? manifest.smart : undefined;
    return { periode: aktiv?.periode, antall: aktiv?.antall ?? 30, synker, melding,
      klare: aktiv?.ids.filter(id => manifest.tracks[id]?.file).length ?? 0 };
  },
  settSmart(periode?: Periode, antall = 30) {
    if (!fs || !eier()) return;
    loadOffline();
    const ids = manifest.smart?.eier === eier() ? manifest.smart.ids : [];
    const skjult = manifest.smart?.eier === eier() ? manifest.smart.skjult : [];
    manifest.smart = periode ? { periode, antall, eier: eier(), ids, valg: ids, skjult } : undefined;
    collectGarbage();
    save();
    runde++;
    synker = false;
    bekreftNett?.(true);
  },
  synkNa() { bekreftNett?.(true); },
  /** Last ned et album eller en spilleliste. Kalles igjen for å synke nye sanger i en spilleliste. */
  saveCollection(kind: CollectionKind, info: Album | Playlist, tracks: Track[], auto = false) {
    if (!fs) return;
    loadOffline();
    const name = 'title' in info ? info.title : info.name;
    const subtitle = 'artist' in info ? info.artist : `${tracks.length} sanger`;
    const prev = manifest.collections[key(kind, info.id)];
    manifest.collections[key(kind, info.id)] = {
      kind, id: info.id, eier: eier(), name, subtitle, coverId: info.coverId ?? tracks[0]?.coverId,
      trackIds: tracks.map((t) => t.id), addedAt: prev?.addedAt ?? new Date().toISOString(),
    };
    addTracks(tracks, false, auto);
    if (prev) collectGarbage(); // sanger som er fjernet fra spillelisten
    if (!auto) void downloadCover(info.coverId);
    save();
  },

  /** Hold en nedlastet spilleliste i takt med serveren (kalles når siden åpnes på nett). */
  syncCollection(kind: CollectionKind, info: Album | Playlist, tracks: Track[]) {
    if (!fs || !manifest.collections[key(kind, info.id)] || (info.trackCount && tracks.length < info.trackCount)) return;
    const e = manifest.collections[key(kind, info.id)].eier;
    if (kind === 'playlist' && (!kanHente() || (e && e !== eier()))) return;
    const cur = manifest.collections[key(kind, info.id)].trackIds.join('|');
    if (cur !== tracks.map((t) => t.id).join('|')) offline.saveCollection(kind, info, tracks, kind === 'playlist');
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
    const smart = manifest.smart;
    if (smart && smart.eier === eier()) {
      const valgt = new Set(list.map(t => t.id));
      smart.ids = smart.ids.filter(id => !valgt.has(id));
      smart.valg = smart.valg.filter(id => !valgt.has(id));
    }
    save();
  },

  removeTrack(id: string) {
    if (!fs || !manifest.tracks[id]) return;
    const smart = manifest.smart;
    if (smart && smart.eier === eier() && smart.ids.includes(id)) {
      smart.ids = smart.ids.filter(t => t !== id);
      smart.valg = smart.valg.filter(t => t !== id);
      smart.skjult.push(id);
    }
    manifest.tracks[id] = { ...manifest.tracks[id], single: false };
    collectGarbage();
    save();
  },

  removeAll() {
    if (!fs) return;
    // Sangene som ventet i køen, må også ut av fremdriften. Ellers står de som «lastes ned» for alltid
    // og kan ikke lastes ned igjen før appen startes på nytt (enqueue hopper over det som er i fremdriften).
    runde++;
    synker = false;
    for (const c of aktive.values()) c.abort();
    for (const id of queue) progress.delete(id);
    queue.length = 0;
    failed.clear();
    try { dirs().root.delete(); } catch { /* allerede borte */ }
    manifest = { ...empty(), quality: manifest.quality };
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

  egneSpillelister() {
    const bruker = eier();
    return this.collections().filter(c => c.kind === 'playlist' && (!c.eier || c.eier === bruker));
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
  tracks(filter?: CollectionKind | 'single'): Track[] {
    const ids = filter && filter !== 'single'
      ? new Set(Object.values(manifest.collections).filter(c => c.kind === filter).flatMap(c => c.trackIds))
      : null;
    return Object.values(manifest.tracks)
      .filter(t => t.file && (ids ? ids.has(t.track.id) : filter !== 'single' || t.single))
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map((t) => t.track);
  },

  nedlastinger() {
    const ventende = new Set(queue);
    const aktiveSpor = [];
    for (const [id, verdi] of progress) {
      const t = manifest.tracks[id];
      if (t && !t.file && !ventende.has(id)) aktiveSpor.push({ track: t.track, verdi });
    }
    return { aktiveSpor, venter: queue.length };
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

export function lagringsplass() {
  return fs?.Paths.totalDiskSpace ?? 0;
}

export function formatBytes(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.round(n / 1e3)} kB`;
}
