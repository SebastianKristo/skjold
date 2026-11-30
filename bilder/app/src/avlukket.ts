import { AppState, Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { api } from './api';
import * as N from './normalize';
import { choose, prompt } from './components/Dialog';
import { plural } from './format';
import { toast } from './store';
import type { Asset, Person } from './types';
import { UnlockMemory, folderFrom, unlockMethods, type PrivateFolder } from './avlukketLogikk';

/**
 * Avlukkede mapper («Runes bilder»): bilder som bare vises inne i mappa (se bilder/docs/KONTRAKT.md). API-kallene, låsen
 * og handlingene «Flytt til mappe» / «Flytt til biblioteket». Ligger for seg (ikke i api.ts).
 */

export type { PrivateFolder } from './avlukketLogikk';

export interface FolderDetail extends PrivateFolder {
  assets: Asset[];
  people: Person[];
}

const path = (id: string, rest = '') => `/api/private-folders/${encodeURIComponent(id)}${rest}`;

export async function listFolders(): Promise<PrivateFolder[]> {
  return ((await api.req<any[]>('/api/private-folders')) ?? []).map(folderFrom);
}

export async function getFolder(id: string, trashed = false): Promise<FolderDetail> {
  const r = await api.req<any>(path(id), { query: trashed ? { trashed: 'true' } : undefined });
  return { ...folderFrom(r), assets: N.assets(r.assets ?? []), people: (r.people ?? []).map(N.person) };
}

export async function createFolder(name: string, opts: { requireUnlock?: boolean; pin?: string; assetIds?: string[] } = {}): Promise<PrivateFolder> {
  const r = await api.req<any>('/api/private-folders', { method: 'POST', body: { name, require_unlock: opts.requireUnlock, pin: opts.pin, asset_ids: opts.assetIds } });
  api.changed();
  return folderFrom(r);
}

export async function updateFolder(id: string, patch: { name?: string; requireUnlock?: boolean; pin?: string | null }): Promise<PrivateFolder> {
  const r = await api.req<any>(path(id), { method: 'PATCH', body: { name: patch.name, require_unlock: patch.requireUnlock, pin: patch.pin } });
  return folderFrom(r);
}

export async function deleteFolder(id: string, assets: 'library' | 'trash') {
  await api.req(path(id), { method: 'DELETE', body: { assets } });
  api.changed();
}

export async function moveIntoFolder(id: string, ids: string[]): Promise<number> {
  const r = await api.req<{ moved: number }>(path(id, '/assets'), { method: 'PUT', body: { ids } });
  api.changed();
  return r.moved;
}

export async function moveToLibrary(id: string, ids: string[]): Promise<number> {
  const r = await api.req<{ moved: number }>(path(id, '/assets'), { method: 'DELETE', body: { ids } });
  api.changed();
  return r.moved;
}

// ---------- låsen ----------

/** Mappene som er låst opp nå. Alt låses igjen når appen går i bakgrunnen. */
export const unlocked = new UnlockMemory();
AppState.addEventListener?.('change', (s) => { if (s === 'background') unlocked.lockAll(); });

async function hasBiometrics(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    // Face ID, Touch ID eller fingeravtrykk. Uten det brukes koden til telefonen (authenticateAsync faller tilbake til den).
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

/**
 * Lås opp mappa hvis den krever det: Face ID / Touch ID / koden til telefonen i appen, PIN-koden til mappa eller
 * passordet til kontoen på web (sjekkes av serveren). Gir true når mappa kan vises.
 */
export async function unlockFolder(f: Pick<PrivateFolder, 'id' | 'name' | 'requireUnlock' | 'hasPin'>): Promise<boolean> {
  if (!f.requireUnlock || unlocked.isOpen(f.id)) return true;
  for (const m of unlockMethods({ platform: Platform.OS, biometrics: await hasBiometrics(), hasPin: f.hasPin })) {
    if (m === 'biometri') {
      try {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: `Åpne «${f.name}»`, cancelLabel: 'Avbryt', fallbackLabel: 'Bruk koden' });
        if (r.success) { unlocked.unlock(f.id); return true; }
        if (r.error === 'user_cancel' || r.error === 'system_cancel' || r.error === 'app_cancel') return false;
      } catch { /* prøv neste */ }
      continue;
    }
    const pin = m === 'pin';
    const v = await prompt(pin ? `PIN-koden til «${f.name}»` : 'Skriv passordet ditt', {
      text: pin ? undefined : `«${f.name}» er låst. Skriv passordet til kontoen for å åpne den.`,
      ok: 'Åpne', placeholder: pin ? 'PIN-kode' : 'Passord', secure: true, numeric: pin,
    });
    if (!v) return false;
    try {
      await api.req(path(f.id, '/unlock'), { method: 'POST', body: pin ? { pin: v } : { password: v } });
      unlocked.unlock(f.id);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  }
  return false;
}

// ---------- handlinger ----------

/** «Flytt til mappe»: velg en avlukket mappe (eller lag en ny), og flytt bildene dit. */
export async function moveToFolderAction(ids: string[], exclude?: string): Promise<boolean> {
  let folders: PrivateFolder[] = [];
  try { folders = (await listFolders()).filter((f) => f.id !== exclude); } catch (e) { toast((e as Error).message); return false; }
  const v = await choose(
    ids.length > 1 ? `Flytt ${ids.length} bilder til en mappe` : 'Flytt til en mappe',
    [
      ...folders.map((f) => ({ value: f.id, label: f.name, subtitle: `${plural(f.count, 'bilde', 'bilder')}${f.requireUnlock ? ' · låst' : ''}`, icon: 'vault' as const })),
      { value: '__ny', label: 'Ny avlukket mappe …', icon: 'plus' as const },
    ],
    'Bildene vises da bare inne i mappa: ikke i tidslinjen, søk, minner, personer eller kart.',
  );
  if (!v) return false;
  try {
    if (v === '__ny') {
      const name = await prompt('Ny avlukket mappe', { placeholder: 'F.eks. «Runes bilder»', ok: 'Lag mappa' });
      if (!name) return false;
      await createFolder(name, { assetIds: ids });
      toast(`${plural(ids.length, 'bilde', 'bilder')} flyttet til «${name}»`);
    } else {
      const n = await moveIntoFolder(v, ids);
      toast(`${plural(n, 'bilde', 'bilder')} flyttet til «${folders.find((f) => f.id === v)?.name ?? 'mappa'}»`);
    }
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

// ---------- admin: import fra en Immich-bruker til en annen bruker ----------

export interface ImportRule {
  id: string;
  immichId: string;
  immichName: string;
  userId: string;
  userName: string;
  kind: 'library' | 'album' | 'folder';
  destName: string | null;
  onDuplicate: 'move' | 'skip';
  requireUnlock: boolean;
  lastRunAt: string | null;
}

const rule = (r: any): ImportRule => ({
  id: r.id, immichId: r.immich_id, immichName: r.immich_name || r.immich_email || 'Immich-bruker', userId: r.user_id,
  userName: r.user_name || r.user_email || '', kind: r.kind, destName: r.dest_name ?? null, onDuplicate: r.on_duplicate,
  requireUnlock: Boolean(r.require_unlock), lastRunAt: r.last_run_at ?? null,
});

export async function importRules(): Promise<ImportRule[]> {
  return ((await api.req<any[]>('/api/admin/immich/imports')) ?? []).map(rule);
}

export async function destinations(userId: string): Promise<{ albums: { id: string; name: string }[]; folders: { id: string; name: string; requireUnlock: boolean }[] }> {
  const r = await api.req<any>(`/api/admin/users/${encodeURIComponent(userId)}/destinations`);
  return { albums: r.albums ?? [], folders: (r.folders ?? []).map((f: any) => ({ id: f.id, name: f.name, requireUnlock: Boolean(f.require_unlock) })) };
}

export async function startImport(body: object): Promise<ImportRule> {
  return rule(await api.req('/api/admin/immich/imports', { method: 'POST', body }));
}

export async function runImport(id: string) {
  return api.req(`/api/admin/immich/imports/${encodeURIComponent(id)}/run`, { method: 'POST', body: {} });
}

export async function forgetImport(id: string) {
  return api.req(`/api/admin/immich/imports/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
