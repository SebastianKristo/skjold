import { AppState, Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from './api';
import * as N from './normalize';
import { choose, prompt } from './components/Dialog';
import { plural } from './format';
import { toast } from './store';
import type { Asset, Person } from './types';
import { folderFrom, unlocked, unlockMethods, type PrivateFolder } from './avlukketLogikk';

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

/** Er feilen «mappa er låst» (nøkkelen mangler eller er utløpt)? */
export const erLaast = (e: unknown) => e instanceof ApiError && e.status === 403 && (e.data as { locked?: boolean } | null)?.locked === true;

export async function getFolder(id: string, trashed = false): Promise<FolderDetail> {
  let r: any;
  try {
    r = await api.req<any>(path(id), { query: trashed ? { trashed: 'true' } : undefined });
  } catch (e) {
    // Nøkkelen er utløpt: glem den, så skjermen spør om Face ID / PIN-koden igjen.
    if (erLaast(e)) unlocked.lock(id);
    throw e;
  }
  return { ...folderFrom(r), assets: N.assets(r.assets ?? []), people: (r.people ?? []).map(N.person) };
}

export async function createFolder(name: string, opts: { requireUnlock?: boolean; pin?: string; assetIds?: string[] } = {}): Promise<PrivateFolder> {
  const r = await api.req<any>('/api/private-folders', { method: 'POST', body: { name, require_unlock: opts.requireUnlock, pin: opts.pin, asset_ids: opts.assetIds } });
  api.changed();
  return folderFrom(r);
}

/**
 * Endre mappa. Å endre eller fjerne PIN-koden, eller slå av låsen, krever gjeldende PIN-kode (`currentPin`) eller
 * passordet til kontoen (`password`).
 */
export async function updateFolder(id: string, patch: { name?: string; requireUnlock?: boolean; pin?: string | null; currentPin?: string; password?: string }): Promise<PrivateFolder> {
  const r = await api.req<any>(path(id), {
    method: 'PATCH',
    body: { name: patch.name, require_unlock: patch.requireUnlock, pin: patch.pin, current_pin: patch.currentPin, password: patch.password },
  });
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

/**
 * Serveren gir innholdet i en låst mappe bare mot en opplåsingsnøkkel, som den gir etter riktig PIN-kode eller passord.
 * Mappene som er åpne (og nøklene) huskes i `unlocked`. Alt låses igjen når appen går i bakgrunnen.
 */
export { unlocked };
AppState.addEventListener?.('change', (s) => { if (s === 'background') unlocked.lockAll(); });

/** Face ID / Touch ID / fingeravtrykk som kan beskytte en verdi i nøkkelringen. */
async function hasBiometrics(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return SecureStore.canUseBiometricAuthentication() && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

// PIN-koden huskes i nøkkelringen bak Face ID / Touch ID (aldri i klartekst, og bare på denne telefonen).
const pinNokkel = (id: string) => `mappe-pin.${id}`;
const bakBiometri = (navn: string): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true, authenticationPrompt: `Åpne «${navn}»`, keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
});

async function huskPin(f: Pick<PrivateFolder, 'id' | 'name'>, pin: string) {
  await SecureStore.setItemAsync(pinNokkel(f.id), pin, bakBiometri(f.name)).catch(() => undefined);
}

export async function glemPin(id: string) {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(pinNokkel(id), { requireAuthentication: true }).catch(() => undefined);
}

/** Den lagrede PIN-koden (spør om Face ID). null: ingen lagret, eller Face ID ble avbrutt. */
async function lagretPin(f: Pick<PrivateFolder, 'id' | 'name'>): Promise<string | null> {
  try { return await SecureStore.getItemAsync(pinNokkel(f.id), bakBiometri(f.name)); } catch { return null; }
}

/** Be serveren om nøkkelen. */
async function hentNokkel(id: string, body: { pin: string } | { password: string }) {
  const r = await api.req<{ key?: string }>(path(id, '/unlock'), { method: 'POST', body });
  unlocked.unlock(id, r?.key ?? null);
}

const ukjentPin = (e: unknown) => e instanceof ApiError && e.status === 401;

/**
 * Lås opp mappa hvis den krever det. Telefonen: Face ID / Touch ID gir PIN-koden fra nøkkelringen, som sendes til
 * serveren. Ellers PIN-koden til mappa eller passordet til kontoen. Uten noen av dem lages en PIN-kode først.
 * Gir true når mappa kan vises.
 */
export async function unlockFolder(f: Pick<PrivateFolder, 'id' | 'name' | 'requireUnlock' | 'hasPin'>): Promise<boolean> {
  if (!f.requireUnlock || unlocked.isOpen(f.id)) return true;
  // Brukeren lagret av en eldre versjon vet ikke om kontoen har passord: spør serveren.
  if (api.user && api.user.hasPassword === undefined) await api.refreshMe().catch(() => undefined);
  const bio = await hasBiometrics();
  for (const m of unlockMethods({ platform: Platform.OS, biometrics: bio, hasPin: f.hasPin, hasPassword: api.user?.hasPassword !== false })) {
    if (m === 'biometri') {
      const pin = await lagretPin(f);
      if (!pin) continue;
      try {
        await hentNokkel(f.id, { pin });
        return true;
      } catch (e) {
        // PIN-koden er endret et annet sted: glem den og spør.
        if (ukjentPin(e)) { await glemPin(f.id); continue; }
        toast((e as Error).message);
        return false;
      }
    }
    if (m === 'ny-pin') return lagPin(f, bio);
    const pin = m === 'pin';
    const v = await prompt(pin ? `PIN-koden til «${f.name}»` : 'Skriv passordet ditt', {
      text: pin
        ? (bio ? 'Etterpå holder det med Face ID / Touch ID på denne telefonen.' : undefined)
        : `«${f.name}» er låst. Skriv passordet til kontoen for å åpne den.${Platform.OS !== 'web' ? ' Med en PIN-kode for mappa holder det med Face ID.' : ''}`,
      ok: 'Åpne', placeholder: pin ? 'PIN-kode' : 'Passord', secure: true, numeric: pin,
    });
    if (!v) return false;
    try {
      await hentNokkel(f.id, pin ? { pin: v } : { password: v });
      if (pin && bio) await huskPin(f, v);
      return true;
    } catch (e) {
      // Verken PIN-kode eller passord finnes: lag en PIN-kode.
      if (e instanceof ApiError && (e.data as { needs_pin?: boolean } | null)?.needs_pin) return lagPin(f, bio);
      toast((e as Error).message);
      return false;
    }
  }
  return false;
}

/** Mappa er låst, men verken den eller kontoen har noe å låse opp med: lag en PIN-kode og lås opp med den. */
async function lagPin(f: Pick<PrivateFolder, 'id' | 'name'>, bio: boolean): Promise<boolean> {
  const pin = await prompt(`Lag en PIN-kode for «${f.name}»`, {
    text: 'Mappa er låst, og kontoen din har ikke passord. Velg en PIN-kode på 4 til 8 sifre. Den trengs for å åpne mappa.',
    ok: 'Lagre', placeholder: 'PIN-kode', secure: true, numeric: true,
  });
  if (!pin) return false;
  try {
    await updateFolder(f.id, { pin });
    await hentNokkel(f.id, { pin });
    if (bio) await huskPin(f, pin);
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/**
 * Bekreft med gjeldende PIN-kode (eller passordet hvis mappa ikke har PIN-kode) før PIN-koden endres eller låsen slås
 * av. Gir det som skal sendes med, `{}` når det ikke er noe å bekrefte med, eller null hvis brukeren avbrøt.
 */
export async function bekreftelse(f: Pick<PrivateFolder, 'name' | 'hasPin'>): Promise<{ currentPin?: string; password?: string } | null> {
  if (f.hasPin) {
    const v = await prompt(`Gjeldende PIN-kode til «${f.name}»`, { ok: 'Fortsett', placeholder: 'PIN-kode', secure: true, numeric: true });
    return v ? { currentPin: v } : null;
  }
  if (api.user?.hasPassword === false) return {};
  const v = await prompt('Skriv passordet ditt', { text: 'For å endre låsen på mappa.', ok: 'Fortsett', placeholder: 'Passord', secure: true });
  return v ? { password: v } : null;
}

/** Etter ny PIN-kode: husk den bak Face ID (den gamle virker ikke lenger), og hent ny nøkkel. */
export async function nyPinLagret(f: Pick<PrivateFolder, 'id' | 'name'>, pin: string | null) {
  await glemPin(f.id);
  unlocked.lock(f.id);
  if (!pin) return;
  await hentNokkel(f.id, { pin }).catch(() => undefined);
  if (await hasBiometrics()) await huskPin(f, pin);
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
