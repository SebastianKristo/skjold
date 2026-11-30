import { AppState, Platform } from 'react-native';
import { api } from './api';
import { addPin, emptyOffline, isPinned, planPinned, planSync, removePin, type OfflineFile, type OfflineState } from './core/offline';
import { cleanPath, extension } from './core/paths';
import type { Entry } from './core/types';
import { getJson, setJson } from './storage';
import { createStore, toast, useStore } from './store';

// «Tilgjengelig offline»: merkede filer og mapper lastes ned til appens dokumentmappe og holdes oppdatert
// med /api/changes (når appen åpnes, kommer i forgrunnen, og hvert femte minutt mens den er åpen).
// Planleggingen (hva som skal lastes ned eller slettes) ligger i core/offline.ts. Finnes ikke på web.

const KEY = 'drive.offline';
export const offlineSupported = Platform.OS !== 'web';

const store = createStore<OfflineState & { syncing: boolean; loaded: boolean; error?: string }>({ ...emptyOffline(), syncing: false, loaded: false });
export const useOffline = () => useStore(store);

async function save() {
  const { pins, files, cursor } = store.get();
  await setJson(KEY, { pins, files, cursor });
}

function setState(s: OfflineState) {
  store.set((o) => ({ ...o, ...s }));
  void save();
}

async function dir() {
  const { Directory, Paths } = await import('expo-file-system');
  const d = new Directory(Paths.document, 'offline', api.user?.id || 'bruker');
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

/** Den lokale kopien av en fil, hvis den er tilgjengelig offline. */
export function localUri(e: Pick<Entry, 'id' | 'etag'>): string | null {
  const f = store.get().files[e.id];
  return f?.local && (!e.etag || f.etag === e.etag) ? f.local : null;
}

export function isOffline(path: string): boolean {
  return isPinned(store.get(), path);
}

async function download(files: OfflineFile[]) {
  if (!files.length) return;
  const { File } = await import('expo-file-system');
  const d = await dir();
  let failed = 0;
  for (const f of files) {
    try {
      const ext = extension(f.name);
      const target = new File(d, `${f.id}${ext ? '.' + ext : ''}`);
      await File.downloadFileAsync(api.client.downloadUrl({ id: f.id }), target, { headers: api.client.authHeaders, idempotent: true });
      store.set((o) => (o.files[f.id] ? { ...o, files: { ...o.files, [f.id]: { ...o.files[f.id], local: target.uri } } } : o));
    } catch {
      failed += 1;
    }
  }
  void save();
  if (failed) store.set((o) => ({ ...o, error: `${failed} fil${failed === 1 ? '' : 'er'} kunne ikke lastes ned.` }));
}

async function removeLocal(files: OfflineFile[]) {
  if (!files.length) return;
  const { File } = await import('expo-file-system');
  for (const f of files) {
    try { if (f.local) { const x = new File(f.local); if (x.exists) x.delete(); } } catch { /* borte allerede */ }
  }
}

/** Alle filer under en mappe (for en mappe som nettopp er merket). */
async function walk(path: string): Promise<Entry[]> {
  const out: Entry[] = [];
  const stack = [path];
  while (stack.length) {
    const p = stack.pop()!;
    const { entries } = await api.client.list(p);
    for (const e of entries) { if (e.type === 'folder') stack.push(e.path); else out.push(e); }
  }
  return out;
}

export async function loadOffline() {
  if (!offlineSupported) return;
  const s = await getJson<OfflineState>(KEY, emptyOffline());
  store.set((o) => ({ ...o, ...emptyOffline(), ...s, loaded: true }));
}

export async function makeOffline(e: Entry) {
  if (!offlineSupported) { toast('Offline finnes bare i appen for iPhone, iPad og Android.'); return; }
  const next = addPin(store.get(), e.path);
  setState(next);
  toast(`${e.name} blir tilgjengelig offline`);
  try {
    const list = e.type === 'folder' ? await walk(e.path) : [e];
    const plan = planPinned(store.get(), list);
    setState(plan.state);
    await download(plan.download);
    // Første gang: hent en cursor, så vi kan følge endringene fra nå av.
    if (store.get().cursor === null) await syncOffline();
  } catch (err) {
    toast((err as Error).message);
  }
}

export async function removeOffline(path: string) {
  const r = removePin(store.get(), cleanPath(path));
  setState(r.state);
  await removeLocal(r.remove);
}

let syncing: Promise<void> | null = null;

/** Hent endringene siden sist og oppdater de lokale kopiene. */
export function syncOffline(): Promise<void> {
  if (!offlineSupported || !api.loggedIn) return Promise.resolve();
  if (!store.get().pins.length) return Promise.resolve();
  if (syncing) return syncing;
  syncing = (async () => {
    store.set((o) => ({ ...o, syncing: true, error: undefined }));
    try {
      let cursor = store.get().cursor ?? 0;
      for (let i = 0; i < 50; i++) {
        const page = await api.client.changes(cursor);
        // cursor=0, eller `reset: true` (serveren kjente ikke cursoren): svaret er hele treet.
        const plan = planSync(store.get(), page.changes, page.cursor, { full: cursor === 0 || page.reset });
        setState(plan.state);
        await removeLocal(plan.remove);
        await download(plan.download);
        cursor = page.cursor;
        if (!page.more) break;
      }
      // Filer som mangler lokalt (nedlasting som feilet sist).
      const missing = Object.values(store.get().files).filter((f) => !f.local);
      if (missing.length) await download(missing);
    } catch (e) {
      store.set((o) => ({ ...o, error: (e as Error).message }));
    } finally {
      store.set((o) => ({ ...o, syncing: false }));
      syncing = null;
    }
  })();
  return syncing;
}

let started = false;
/** Start synken: nå, når appen kommer i forgrunnen, og hvert femte minutt. */
export function startOfflineSync() {
  if (started || !offlineSupported) return;
  started = true;
  void loadOffline().then(() => syncOffline());
  AppState.addEventListener('change', (s) => { if (s === 'active') void syncOffline(); });
  setInterval(() => { if (AppState.currentState === 'active') void syncOffline(); }, 5 * 60_000);
}
