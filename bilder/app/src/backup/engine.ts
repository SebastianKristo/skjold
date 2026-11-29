import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from '../api';
import { Sha1 } from '../sha1';
import { getJson, setJson } from '../storage';

// Backup fra telefonen til Skjold Bilder-serveren.
//
// Flyten (samme idé som i Immich):
//  1. Finn bildene og videoene i albumene du har valgt (expo-media-library).
//  2. Regn ut SHA-1 av filene som ikke er sjekket før (i biter, så store videoer går fint).
//  3. Send sjekksummene til POST /api/assets/check. Det serveren allerede har, lastes ikke opp igjen.
//  4. Last opp resten med POST /api/assets (multipart), én om gangen, med fremdrift.
// Det som er ferdig, huskes (id + endringstid), så neste runde bare ser på nye bilder.
// Kjøres mens appen er åpen, og av bakgrunnsoppgaven i task.ts når systemet tillater det.

export const BACKUP_TASK = 'skjold-bilder-backup';

export interface BackupSettings {
  enabled: boolean;
  albumIds: string[];
  wifiOnly: boolean;
  chargingOnly: boolean;
  videos: boolean;
  background: boolean;
}

export type BackupState = 'idle' | 'checking' | 'running' | 'waiting' | 'done' | 'error' | 'off';

export interface BackupStatus extends BackupSettings {
  state: BackupState;
  /** Hvorfor den venter («Venter på Wi-Fi»), eller feilen. */
  message: string | null;
  total: number;
  backedUp: number;
  remaining: number;
  current: { name: string; progress: number } | null;
  uploadedThisRun: number;
  lastRun: number | null;
  lastBackground: number | null;
}

const KEY_SETTINGS = 'bilder.backup.settings';
const KEY_DONE = 'bilder.backup.done';
const KEY_SUMS = 'bilder.backup.sums';
const KEY_META = 'bilder.backup.meta';
const KEY_DEVICE = 'bilder.backup.device';

const DEFAULTS: BackupSettings = { enabled: false, albumIds: [], wifiOnly: true, chargingOnly: false, videos: true, background: true };

let status: BackupStatus = { ...DEFAULTS, state: 'off', message: null, total: 0, backedUp: 0, remaining: 0, current: null, uploadedThisRun: 0, lastRun: null, lastBackground: null };
const ls = new Set<() => void>();
function update(patch: Partial<BackupStatus>) {
  status = { ...status, ...patch };
  ls.forEach((l) => l());
}

export function useBackupStatus() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => status);
}

let loaded: Promise<void> | null = null;
function ensureLoaded() {
  if (!loaded) {
    loaded = (async () => {
      const s = await getJson<BackupSettings>(KEY_SETTINGS, DEFAULTS);
      const meta = await getJson<{ lastRun: number | null; lastBackground: number | null; total: number; backedUp: number }>(KEY_META, { lastRun: null, lastBackground: null, total: 0, backedUp: 0 });
      update({ ...DEFAULTS, ...s, ...meta, remaining: Math.max(0, meta.total - meta.backedUp), state: s.enabled ? 'idle' : 'off' });
    })();
  }
  return loaded;
}
void ensureLoaded();

export async function getSettings(): Promise<BackupSettings> {
  await ensureLoaded();
  const { enabled, albumIds, wifiOnly, chargingOnly, videos, background } = status;
  return { enabled, albumIds, wifiOnly, chargingOnly, videos, background };
}

export async function saveSettings(patch: Partial<BackupSettings>) {
  const next = { ...(await getSettings()), ...patch };
  update({ ...next, state: next.enabled ? (status.state === 'off' ? 'idle' : status.state) : 'off' });
  await setJson(KEY_SETTINGS, next);
  await syncBackgroundTask(next);
}

/** Registrer eller fjern bakgrunnsoppgaven ut fra innstillingene. */
export async function syncBackgroundTask(s?: BackupSettings) {
  if (Platform.OS === 'web') return;
  const settings = s ?? (await getSettings());
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const BT = require('expo-background-task') as typeof import('expo-background-task');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TM = require('expo-task-manager') as typeof import('expo-task-manager');
    const registered = await TM.isTaskRegisteredAsync(BACKUP_TASK);
    if (settings.enabled && settings.background && !registered) await BT.registerTaskAsync(BACKUP_TASK, { minimumInterval: 15 });
    if ((!settings.enabled || !settings.background) && registered) await BT.unregisterTaskAsync(BACKUP_TASK);
  } catch { /* ikke tilgjengelig (f.eks. Expo Go) */ }
}

export async function backgroundAvailable(): Promise<'available' | 'restricted' | 'unavailable'> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const BT = require('expo-background-task') as typeof import('expo-background-task');
    const st = await BT.getStatusAsync();
    return st === BT.BackgroundTaskStatus.Available ? 'available' : 'restricted';
  } catch { return 'unavailable'; }
}

async function deviceId(): Promise<string> {
  let id = await getJson<string | null>(KEY_DEVICE, null);
  if (!id) {
    id = `${Platform.OS}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    await setJson(KEY_DEVICE, id);
  }
  return id;
}

/** Er vilkårene (Wi-Fi, lading) oppfylt? Gir tilbake grunnen hvis ikke. */
async function conditions(s: BackupSettings): Promise<string | null> {
  if (s.wifiOnly) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Network = require('expo-network') as typeof import('expo-network');
      const n = await Network.getNetworkStateAsync();
      if (n.type !== Network.NetworkStateType.WIFI && n.type !== Network.NetworkStateType.ETHERNET) return 'Venter på Wi-Fi';
    } catch { /* ukjent: prøv likevel */ }
  }
  if (s.chargingOnly) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Battery = require('expo-battery') as typeof import('expo-battery');
      const b = await Battery.getBatteryStateAsync();
      if (b !== Battery.BatteryState.CHARGING && b !== Battery.BatteryState.FULL) return 'Venter på lading';
    } catch { /* ukjent */ }
  }
  return null;
}

async function sha1File(uri: string): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const handle = new File(uri).open();
  const h = new Sha1();
  try {
    for (;;) {
      const chunk = await handle.readBytes(1024 * 1024);
      if (!chunk.length) break;
      h.update(chunk);
    }
  } finally {
    handle.close();
  }
  return h.hex();
}

type MLAsset = { id: string; filename: string; mediaType: string; creationTime: number; modificationTime: number };

/** Alle bilder og videoer i albumene du har valgt (uten duplikater). */
async function listDeviceAssets(s: BackupSettings): Promise<MLAsset[]> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
  const types = s.videos ? [ML.MediaType.photo, ML.MediaType.video] : [ML.MediaType.photo];
  const seen = new Map<string, MLAsset>();
  for (const album of s.albumIds) {
    let after: string | undefined;
    for (;;) {
      const page = await ML.getAssetsAsync({ album, first: 500, after, mediaType: types, sortBy: [[ML.SortBy.creationTime, false]] });
      for (const a of page.assets) seen.set(a.id, a as unknown as MLAsset);
      if (!page.hasNextPage) break;
      after = page.endCursor;
    }
  }
  return [...seen.values()].sort((a, b) => b.creationTime - a.creationTime);
}

let running: Promise<number> | null = null;
let cancelled = false;

export function cancelBackup() { cancelled = true; }

/**
 * Én runde med backup. `deadline` (ms) brukes i bakgrunnen, der iOS gir appen omtrent 30 sekunder.
 * Gir tilbake hvor mange filer som ble lastet opp.
 */
export function runBackup(opts: { deadline?: number; background?: boolean } = {}): Promise<number> {
  if (running) return running;
  running = doRun(opts).finally(() => { running = null; });
  return running;
}

async function doRun({ deadline, background }: { deadline?: number; background?: boolean }): Promise<number> {
  if (Platform.OS === 'web') return 0;
  await ensureLoaded();
  const s = await getSettings();
  if (!s.enabled) { update({ state: 'off' }); return 0; }
  if (!api.ready) await api.load();
  if (!api.loggedIn) { update({ state: 'waiting', message: 'Logg inn for å ta backup' }); return 0; }
  if (!s.albumIds.length) { update({ state: 'waiting', message: 'Velg hvilke album som skal med' }); return 0; }
  const why = await conditions(s);
  if (why) { update({ state: 'waiting', message: why }); return 0; }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const perm = await ML.getPermissionsAsync();
  if (!perm.granted) { update({ state: 'error', message: 'Skjold Bilder har ikke tilgang til bildene. Gi tilgang i Innstillinger.' }); return 0; }

  cancelled = false;
  update({ state: 'checking', message: 'Ser etter nye bilder …', uploadedThisRun: 0, current: null });
  const done = await getJson<Record<string, number>>(KEY_DONE, {});
  const sums = await getJson<Record<string, string>>(KEY_SUMS, {});
  const dev = await deviceId();
  let uploaded = 0;
  try {
    const all = await listDeviceAssets(s);
    const todo = all.filter((a) => done[a.id] !== a.modificationTime);
    update({ total: all.length, backedUp: all.length - todo.length, remaining: todo.length });
    const out = () => (deadline !== undefined && Date.now() > deadline) || cancelled;

    for (let i = 0; i < todo.length && !out(); i += 25) {
      const batch = todo.slice(i, i + 25);
      // 2. Sjekksummer
      const withFiles: { a: MLAsset; uri: string; sum: string }[] = [];
      for (const a of batch) {
        if (out()) break;
        const info = await ML.getAssetInfoAsync(a.id, { shouldDownloadFromNetwork: true });
        const uri = info.localUri ?? info.uri;
        if (!uri) continue;
        const key = `${a.id}:${a.modificationTime}`;
        const sum = sums[key] ?? (await sha1File(uri));
        sums[key] = sum;
        withFiles.push({ a, uri, sum });
      }
      // 3. Hva har serveren allerede?
      const existing = await api.checkChecksums(withFiles.map((x) => x.sum));
      update({ state: 'running', message: null });
      // 4. Last opp det som mangler
      for (const f of withFiles) {
        if (out()) break;
        if (!existing.has(f.sum)) {
          update({ current: { name: f.a.filename, progress: 0 } });
          const task = FS.createUploadTask(`${api.serverUrl}/api/assets`, f.uri, {
            httpMethod: 'POST',
            uploadType: FS.FileSystemUploadType.MULTIPART,
            fieldName: 'file',
            parameters: { device_asset_id: f.a.id, device_id: dev, taken_at: new Date(f.a.creationTime).toISOString(), checksum: f.sum },
            headers: api.authHeaders,
            sessionType: FS.FileSystemSessionType.BACKGROUND,
          }, (p) => update({ current: { name: f.a.filename, progress: p.totalBytesExpectedToSend ? p.totalBytesSent / p.totalBytesExpectedToSend : 0 } }));
          const res = await task.uploadAsync();
          if (!res || res.status >= 400) throw new Error(`Opplastingen av ${f.a.filename} feilet (${res?.status ?? 'ingen svar'}).`);
          let dup = false;
          try { dup = Boolean((JSON.parse(res.body) as { duplicate?: boolean }).duplicate); } catch { /* ikke JSON */ }
          if (!dup) uploaded += 1;
        }
        done[f.a.id] = f.a.modificationTime;
        update({ backedUp: status.backedUp + 1, remaining: Math.max(0, status.remaining - 1), uploadedThisRun: uploaded, current: null });
      }
      await setJson(KEY_DONE, done);
      await setJson(KEY_SUMS, sums);
    }
    const finished = status.remaining === 0;
    update({ state: finished ? 'done' : 'idle', message: finished ? null : cancelled ? 'Stoppet' : 'Fortsetter neste gang', current: null, lastRun: Date.now(), ...(background ? { lastBackground: Date.now() } : {}) });
    if (uploaded > 0) api.changed();
  } catch (e) {
    update({ state: 'error', message: (e as Error).message, current: null, lastRun: Date.now() });
  } finally {
    await setJson(KEY_DONE, done);
    await setJson(KEY_SUMS, sums);
    await setJson(KEY_META, { lastRun: status.lastRun, lastBackground: status.lastBackground, total: status.total, backedUp: status.backedUp });
  }
  return uploaded;
}

let listening = false;
/** Mens appen er åpen: ta backup ved start og hver gang appen kommer tilbake i forgrunnen. */
export async function startForegroundBackup() {
  if (Platform.OS === 'web') return;
  await ensureLoaded();
  await syncBackgroundTask();
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', (st) => { if (st === 'active' && status.enabled) void runBackup(); });
  }
  if (status.enabled) void runBackup();
}

/** Glem hva som er sjekket (neste runde sjekker alt mot serveren igjen). */
export async function resetBackup() {
  await setJson(KEY_DONE, {});
  await setJson(KEY_META, { lastRun: null, lastBackground: null, total: 0, backedUp: 0 });
  update({ backedUp: 0, remaining: status.total, lastRun: null });
}
