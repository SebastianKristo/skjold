import { AppState, Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from './api';
import * as N from './normalize';
import { choose, kodeArk, prompt } from './components/Dialog';
import type { KodeSvar } from './components/LaastMappeArk';
import { plural } from './format';
import { toast } from './store';
import type { Asset, Person } from './types';
import { folderFrom, opplasingsfeil, unlocked, type KodeType, type PrivateFolder } from './avlukketLogikk';

/**
 * Låste mapper (i koden og kontrakten: avlukkede mapper, «Tronds bilder»): bilder som bare vises inne i mappa (se
 * bilder/docs/KONTRAKT.md). API-kallene, låsen (passord eller PIN-kode, Face ID / Touch ID, «Hold åpen», «Lås nå») og
 * handlingene «Flytt til låst mappe» / «Flytt ut». Arket ligger i components/LaastMappeArk.tsx.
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

export async function createFolder(name: string, opts: { requireUnlock?: boolean; pin?: string; lockType?: KodeType; assetIds?: string[] } = {}): Promise<PrivateFolder> {
  const r = await api.req<any>('/api/private-folders', { method: 'POST', body: { name, require_unlock: opts.requireUnlock, pin: opts.pin, lock_type: opts.lockType, asset_ids: opts.assetIds } });
  api.changed();
  return folderFrom(r);
}

/**
 * Endre mappa. Å endre eller fjerne PIN-koden, eller slå av låsen, krever gjeldende PIN-kode (`currentPin`) eller
 * passordet til kontoen (`password`).
 */
export async function updateFolder(id: string, patch: { name?: string; requireUnlock?: boolean; pin?: string | null; lockType?: KodeType; currentPin?: string; password?: string }): Promise<PrivateFolder> {
  const r = await api.req<any>(path(id), {
    method: 'PATCH',
    body: { name: patch.name, require_unlock: patch.requireUnlock, pin: patch.pin, lock_type: patch.lockType, current_pin: patch.currentPin, password: patch.password },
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

/** Be serveren om nøkkelen. `minutter`: «Hold åpen» (1–15). */
async function hentNokkel(id: string, body: { pin: string } | { password: string }, minutter = 5) {
  const r = await api.req<{ key?: string }>(path(id, '/unlock'), { method: 'POST', body: { ...body, minutes: minutter } });
  unlocked.unlock(id, r?.key ?? null, Date.now(), minutter * 60_000);
}

const ukjentPin = (e: unknown) => e instanceof ApiError && e.status === 401;
const biometriNavn = () => (Platform.OS === 'ios' ? 'Bruk Face ID' : 'Bruk fingeravtrykk');

/** Feilen fra serveren som tekst under feltet. */
const feilTekst = (e: unknown, type: KodeType | 'konto') =>
  e instanceof ApiError ? opplasingsfeil(e.status, e.data as { retry_after?: number; error?: string } | null, type) : (e as Error).message;

/**
 * Lås opp mappa hvis den krever det. Telefonen: Face ID / Touch ID gir koden fra nøkkelringen, som sendes til
 * serveren. Ellers opplåsingsarket: koden til mappa (PIN-kode eller passord) eller passordet til kontoen, og hvor
 * lenge mappa skal holdes åpen. Har verken mappa kode eller kontoen passord, lages en kode først.
 * Gir true når mappa kan vises.
 */
export async function unlockFolder(f: Pick<PrivateFolder, 'id' | 'name' | 'requireUnlock' | 'hasPin' | 'lockType'>): Promise<boolean> {
  if (!f.requireUnlock || unlocked.isOpen(f.id)) return true;
  // Brukeren lagret av en eldre versjon vet ikke om kontoen har passord: spør serveren.
  if (api.user && api.user.hasPassword === undefined) await api.refreshMe().catch(() => undefined);
  const kontoPassord = api.user?.hasPassword !== false;
  if (!f.hasPin && !kontoPassord) return lagPin(f);
  const bio = f.hasPin && (await hasBiometrics());
  const medBiometri = async (): Promise<string | null> => {
    const pin = await lagretPin(f);
    if (!pin) return 'Fant ingen lagret kode. Skriv den inn én gang, så holder Face ID neste gang.';
    try {
      await hentNokkel(f.id, { pin });
      return null;
    } catch (e) {
      // Koden er endret et annet sted: glem den og spør.
      if (ukjentPin(e)) { await glemPin(f.id); return 'Koden er endret. Skriv den nye.'; }
      return feilTekst(e, f.lockType ?? 'pin');
    }
  };
  // Face ID med en gang når koden er lagret; arket bare hvis det ikke gikk.
  if (bio && (await medBiometri()) === null) return true;
  const type: KodeType | 'konto' = f.hasPin ? (f.lockType ?? 'pin') : 'konto';
  const svar = await kodeArk({
    modus: 'opp',
    tittel: `Lås opp «${f.name}»`,
    tekst: type === 'konto'
      ? 'Skriv passordet til kontoen din.'
      : bio ? 'Etterpå holder det med Face ID / Touch ID på denne enheten.' : undefined,
    type,
    kontoPassord: f.hasPin && kontoPassord,
    biometri: bio ? biometriNavn() : null,
    send: async (v: KodeSvar) => {
      if (v.biometri) return medBiometri();
      try {
        await hentNokkel(f.id, v.type === 'konto' ? { password: v.kode } : { pin: v.kode }, v.minutter);
        if (v.type !== 'konto' && (await hasBiometrics())) await huskPin(f, v.kode);
        return null;
      } catch (e) {
        if (e instanceof ApiError && (e.data as { needs_pin?: boolean } | null)?.needs_pin) return 'Mappa har ingen kode. Lag en under Innstillinger for mappa.';
        return feilTekst(e, v.type);
      }
    },
  });
  return svar !== null;
}

/** Mappa er låst, men verken den eller kontoen har noe å låse opp med: lag en kode og lås opp med den. */
async function lagPin(f: Pick<PrivateFolder, 'id' | 'name'>): Promise<boolean> {
  const svar = await kodeArk({
    modus: 'endre',
    tittel: `Lag en kode for «${f.name}»`,
    tekst: 'Mappa er låst, og kontoen din har ikke passord. Velg et passord eller en PIN-kode. Den trengs for å åpne mappa.',
    gammel: null,
    send: async (v) => {
      try {
        await updateFolder(f.id, { pin: v.kode, lockType: v.type as KodeType });
        await hentNokkel(f.id, { pin: v.kode });
        if (await hasBiometrics()) await huskPin(f, v.kode);
        return null;
      } catch (e) { return feilTekst(e, v.type); }
    },
  });
  return svar !== null;
}

/**
 * «Ny låst mappe»: navn, passord eller PIN-kode (to ganger) og advarselen om glemt kode. `assetIds` flyttes inn med en
 * gang. Gir mappa, eller null hvis brukeren avbrøt.
 */
export async function nyLaastMappe(assetIds?: string[]): Promise<PrivateFolder | null> {
  let laget = null as PrivateFolder | null;
  const svar = await kodeArk({
    modus: 'ny',
    tittel: 'Ny låst mappe',
    tekst: 'Bildene i mappa vises ikke i tidslinjen, søk, minner, personer, kart, album eller delte lenker. Bare du kan åpne den.',
    navn: '',
    send: async (v) => {
      try {
        laget = await createFolder(v.navn ?? '', { requireUnlock: true, pin: v.kode, lockType: v.type as KodeType, assetIds });
        if (await hasBiometrics()) await huskPin(laget, v.kode);
        return null;
      } catch (e) { return { felt: 'kode', melding: (e as Error).message }; }
    },
  });
  return svar ? laget : null;
}

/** «Endre koden»: gjeldende kode (eller passordet til kontoen), så ny PIN-kode eller nytt passord. */
export async function endreKode(f: Pick<PrivateFolder, 'id' | 'name' | 'hasPin' | 'lockType' | 'requireUnlock'>): Promise<boolean> {
  const gammel: KodeType | 'konto' | null = f.hasPin ? (f.lockType ?? 'pin') : api.user?.hasPassword === false ? null : f.requireUnlock ? 'konto' : null;
  const svar = await kodeArk({
    modus: 'endre',
    tittel: f.hasPin ? 'Endre koden' : 'Lag en kode for mappa',
    tekst: `For «${f.name}». Gamle opplåsinger slutter å virke på alle enheter.`,
    gammel,
    send: async (v) => {
      try {
        const bekreft = !gammel ? {} : gammel === 'konto' ? { password: v.gammel } : { currentPin: v.gammel };
        await updateFolder(f.id, { pin: v.kode, lockType: v.type as KodeType, ...bekreft });
        return null;
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 429)) return { felt: 'gammel', melding: feilTekst(e, gammel === 'konto' ? 'konto' : (gammel ?? 'pin')) };
        return { felt: 'kode', melding: (e as Error).message };
      }
    },
  });
  if (!svar) return false;
  await nyPinLagret(f, svar.kode);
  return true;
}

/** «Lås nå»: glem nøkkelen her, og be serveren gjøre alle nøklene til mappa ugyldige (alle enheter). */
export async function laasNa(id: string) {
  unlocked.lock(id);
  await api.req(path(id, '/lock'), { method: 'POST', body: {} }).catch(() => undefined);
}

/** «Lås alle nå». */
export async function laasAlle() {
  unlocked.lockAll();
  await api.req('/api/private-folders/lock', { method: 'POST', body: {} }).catch(() => undefined);
}

/**
 * Bekreft med gjeldende PIN-kode (eller passordet hvis mappa ikke har PIN-kode) før PIN-koden endres eller låsen slås
 * av. Gir det som skal sendes med, `{}` når det ikke er noe å bekrefte med, eller null hvis brukeren avbrøt.
 */
export async function bekreftelse(f: Pick<PrivateFolder, 'name' | 'hasPin' | 'lockType'>): Promise<{ currentPin?: string; password?: string } | null> {
  if (f.hasPin) {
    const pin = f.lockType !== 'password';
    const v = await prompt(pin ? `Gjeldende PIN-kode til «${f.name}»` : `Gjeldende passord til «${f.name}»`, { ok: 'Fortsett', placeholder: pin ? 'PIN-kode' : 'Passord', secure: true, numeric: pin });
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

/** «Flytt til låst mappe»: velg en låst mappe (eller lag en ny), og flytt bildene dit. */
export async function moveToFolderAction(ids: string[], exclude?: string): Promise<boolean> {
  let folders: PrivateFolder[] = [];
  try { folders = (await listFolders()).filter((f) => f.id !== exclude); } catch (e) { toast((e as Error).message); return false; }
  const v = await choose(
    ids.length > 1 ? `Flytt ${ids.length} bilder til låst mappe` : 'Flytt til låst mappe',
    [
      ...folders.map((f) => ({ value: f.id, label: f.name, subtitle: `${plural(f.count, 'bilde', 'bilder')}${f.requireUnlock ? ' · låst' : ' · ikke låst'}`, icon: f.requireUnlock ? 'lock' as const : 'vault' as const })),
      { value: '__ny', label: 'Ny låst mappe …', icon: 'plus' as const },
    ],
    'Bildene vises da bare inne i mappa: ikke i tidslinjen, søk, minner, personer, kart eller delte lenker.',
  );
  if (!v) return false;
  try {
    if (v === '__ny') {
      const ny = await nyLaastMappe(ids);
      if (!ny) return false;
      toast(`${plural(ids.length, 'bilde', 'bilder')} flyttet til «${ny.name}»`);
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
