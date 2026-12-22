import { publish } from '../widgetBridge';
import { ringAndel } from './ring';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from '../api';
import { sha1FraFil, sha1Hex } from '../sha1';
import { fileFor, getJson, setJson } from '../storage';
import { lokalForBackup, naavaerendeNett, sjekkLokal, lokal, startLokal } from '../lokal';
import { isLivePhoto, needsBackup } from './live';
import { backupNett, debounce, hindring, nettvakt, opplastingsAdresse, ventPaLokal, type NettType } from './nett';
import { UstottetFiltype, kvittering, lesKvitteringer, merkFunnet, restRader, tom, utenUtelatt, type RestRad } from './fremdrift';

// Backup fra telefonen til Skjold Bilder-serveren.
//
// Flyten (samme idé som i Immich):
//  1. Finn bildene og videoene i albumene du har valgt (expo-media-library).
//  2. Les originalen og eventuell videodel i biter. Navn, tidspunkt og lokal id er ikke bevis på backup.
//  3. Send sjekksummene til POST /api/assets/check. Det serveren allerede har, lastes ikke opp igjen.
//  4. Last opp resten med POST /api/assets (multipart), én om gangen, med fremdrift.
// Det som er ferdig, huskes (id + endringstid), så neste runde bare ser på nye bilder.
//
// Levende bilder:
//  - iPhone (Live Photos): bildet og videoen er to ressurser i Bilder-biblioteket. expo-media-library (SDK 58) gir
//    `mediaSubtypes: ['livePhoto']`, og `getAssetInfoAsync` skriver den sammenkoblede videoen (MOV med samme
//    ContentIdentifier) til en midlertidig fil (`pairedVideoAsset.uri`). Vi laster opp begge; serveren kobler dem.
//    Bilder som ble tatt backup av før dette fantes, får videoen lastet opp i neste runde (KEY_LIVE).
//  - Android (Google/Samsung Motion Photos): videoen ligger inne i JPEG/HEIC-filen, så filen lastes opp som den er,
//    og serveren henter ut videoen.
// Kjøres av seg selv: når appen åpnes og kommer i forgrunnen, når bildebiblioteket endres mens appen er åpen,
// og av bakgrunnsoppgaven i task.ts når systemet tillater det.
//
// Lokalt nett (lokal.ts): er telefonen hjemme, går opplastingen rett til serveren på hjemmenettet. Ellers går den
// gjennom Skjold Cloud, og da venter filer over 95 MB (Cloudflare tar høyst 100 MB per forespørsel) til du er hjemme.

export const BACKUP_TASK = 'skjold-bilder-backup';

export interface BackupSettings {
  enabled: boolean;
  albumIds: string[];
  wifiOnly: boolean;
  chargingOnly: boolean;
  videos: boolean;
  background: boolean;
  /** «Bare last opp på lokalt nett». */
  localOnly: boolean;
  /** Hele bildebiblioteket (i stedet for valgte album). */
  allPhotos: boolean;
  /** Album som holdes utenfor (også når hele biblioteket er med). */
  excludedAlbumIds: string[];
}

export type BackupState = 'idle' | 'checking' | 'running' | 'waiting' | 'done' | 'error' | 'off';

export interface BackupStatus extends BackupSettings {
  state: BackupState;
  /** Hvorfor den venter («Venter på Wi-Fi»), eller feilen. */
  message: string | null;
  total: number;
  backedUp: number;
  remaining: number;
  ringProgress?: number;
  /** Filen som behandles nå. `steg` sier hva som skjer hvis det ikke er opplasting («Henter fra iCloud …»). */
  current: { name: string; progress: number; sekunder?: number; steg?: string } | null;
  uploadedThisRun: number;
  /** Store filer som venter på lokalt nett. */
  deferred: number;
  lastRun: number | null;
  lastBackground: number | null;
}

function backupPrefiks(server: string, bruker: string) {
  return 'v2.' + sha1Hex(new TextEncoder().encode(JSON.stringify([server, bruker]))) + '.';
}

const KEY_SETTINGS = 'bilder.backup.settings';
const KEY_LOGG = 'bilder.backup.kvitteringer';
const KEY_DONE = 'bilder.backup.done';
const KEY_SUMS = 'bilder.backup.sums';
const KEY_META = 'bilder.backup.meta';
const KEY_DEVICE = 'bilder.backup.device';
const KEY_LIVE = 'bilder.backup.live';
const KEY_OFFERED = 'bilder.backup.tilbudt';
const KEY_FULL = 'bilder.backup.full';

/** Lagringsgrensen på serveren er nådd (507). Køen stopper, i stedet for å prøve den samme filen om og om igjen. */
class FullError extends Error {}
/** «Stopp» ble trykket (eller en ny runde tok over) mens en fil ble lastet opp. */
class Avbrutt extends Error {}
/** Hvor lenge backup venter av seg selv etter 507. «Ta backup nå» prøver med en gang. */
const FULL_PAUSE_MS = 60 * 60_000;
/** Meldingen fra serveren («Lagringsgrensen din er nådd (… av …).»), eller en egen hvis svaret ikke har den. */
function fullMelding(body: string | undefined): string {
  let m = '';
  try { m = String((JSON.parse(body ?? '') as { error?: unknown }).error ?? ''); } catch { /* ikke JSON */ }
  return `${m || 'Lagringsgrensen din er nådd.'} Slett noe, eller be eieren om mer plass. Backup er satt på pause.`;
}

const DEFAULTS: BackupSettings = { enabled: false, albumIds: [], wifiOnly: true, chargingOnly: false, videos: true, background: true, localOnly: false, allPhotos: false, excludedAlbumIds: [] };

let status: BackupStatus = { ...DEFAULTS, state: 'off', message: null, total: 0, backedUp: 0, remaining: 0, current: null, uploadedThisRun: 0, deferred: 0, lastRun: null, lastBackground: null };
const ls = new Set<() => void>();
/** Sist noe skjedde i backupen (brukes til å se om en runde har hengt seg). */
let sistLiv = Date.now();
let varsel: ReturnType<typeof setTimeout> | undefined;
let lastWidget = 0;
function update(patch: Partial<BackupStatus>) {
  sistLiv = Date.now();
  const previous = status;
  status = { ...status, ...patch };
  if (eier && !api.demo && (previous.state !== status.state || Date.now() - lastWidget > 60000 || (status.state !== 'running' && status.total !== previous.total))) {
    lastWidget = Date.now();
    const {state,total,remaining,enabled,lastRun}=status;
    void publish('backup',{state,total,remaining,enabled,lastRun});
  }
  // Mange filer kan bekreftes i samme svar. La React få siste status etter at svaret er behandlet.
  if (varsel !== undefined) return;
  varsel = setTimeout(() => {
    varsel = undefined;
    for (const l of [...ls]) l();
  }, 0);
}

function abonner(l: () => void) {
  ls.add(l);
  return () => { ls.delete(l); };
}

export function useLasterOpp() {
  return useSyncExternalStore(abonner, () => status.state === 'running' && status.remaining > 0);
}

export function aktivMiniatyr() {
  const a = rest.naa ? rest.todo.get(rest.naa) : null;
  return a?.mediaType === 'photo' ? a.uri : undefined;
}

export function useBackupStatus() {
  return useSyncExternalStore(abonner, () => status);
}

// Gamle statusfiler mangler konto og kan inneholde antatte treff. Kontroller dem på nytt.
function konto() {
  return api.loggedIn && api.user?.id ? JSON.stringify([api.serverUrl, api.user.id]) : '';
}
let eier = '';
let prefiks = '';
let loaded: Promise<void> | null = null;
function ensureLoaded() {
  if (!loaded) {
    const her = prefiks;
    if (!her) return Promise.resolve();
    loaded = (async () => {
      // Bare en økt som ble lest fra telefonen ved oppstart kan overta de gamle valgene.
      // Aldri overfør de gamle antallene eller sjekksummene.
      const flyttet = await getJson<string>(KEY_SETTINGS + '.flyttet', '');
      const tidligere = !flyttet && api.lagretKonto === eier;
      const valg = tidligere ? await getJson<BackupSettings>(KEY_SETTINGS, DEFAULTS) : DEFAULTS;
      const s = await getJson<BackupSettings>(her + KEY_SETTINGS, valg);
      if (!flyttet && her === prefiks) {
        await setJson(her + KEY_SETTINGS, s);
        await setJson(KEY_SETTINGS + '.flyttet', her);
      }
      const meta = await getJson<{ lastRun: number | null; lastBackground: number | null; total: number; backedUp: number }>(her + KEY_META, { lastRun: null, lastBackground: null, total: 0, backedUp: 0 });
      if (her !== prefiks) return;
      // Etter tvungen lukking er den siste kvitteringen nyere enn den lagrede telleren.
      try {
        if (Platform.OS !== 'web' && fileFor(her + KEY_LOGG).size) {
          const l = await hentLager();
          if (l.fremdrift) Object.assign(meta, l.fremdrift);
        }
      } catch { /* doRun viser lesefeilen og åpner for et nytt forsøk. */ }
      if (her !== prefiks) return;
      update({ ...DEFAULTS, ...s, ...meta, remaining: Math.max(0, meta.total - meta.backedUp), state: s.enabled ? 'idle' : 'off' });
    })();
  }
  return loaded;
}


/**
 * Hva som er tatt vare på (id → endringstid), sjekksummer og Live Photo-videoer. Lastes én gang og deles av alle
 * runder. Før hadde hver runde sin egen kopi: en gammel runde som våknet etter at appen hadde ligget i bakgrunnen,
 * skrev sin utdaterte kopi over den nye, og fremdriften gikk tapt.
 */
type Lager = {
  fremdrift: ReturnType<typeof lesKvitteringer>;
  logg: ReturnType<typeof fileFor>;
  done: Record<string, number>;
  sums: Record<string, string>;
  liveDone: Record<string, number>;
};
let lager: Promise<Lager> | null = null;
function hentLager() {
  if (!lager) {
    const her = prefiks;
    lager = (async () => {
      const done = await getJson<Record<string, number>>(her + KEY_DONE, {});
      const sums = await getJson<Record<string, string>>(her + KEY_SUMS, {});
      const liveDone = await getJson<Record<string, number>>(her + KEY_LIVE, {});
      const logg = fileFor(her + KEY_LOGG);
      const fremdrift = logg.exists ? lesKvitteringer(await logg.text(), done, liveDone) : undefined;
      return { done, sums, liveDone, logg, fremdrift };
    })();
  }
  return lager;
}

// Bytt ut den gamle filen først når hele den nye er skrevet. Behold kvitteringene
// til begge listene er på plass. En gammel runde kan aldri tømme en nyere logg.
async function lagreLager() {
  const her = prefiks, min = runde;
  const gyldig = () => her && her === prefiks && min === runde;
  if (!gyldig()) return;
  try {
    const l = await hentLager();
    if (!gyldig()) return;
    const meta = { lastRun: status.lastRun, lastBackground: status.lastBackground, total: status.total, backedUp: status.backedUp };
    for (const [key, verdi] of [[KEY_DONE, l.done], [KEY_LIVE, l.liveDone], [KEY_SUMS, l.sums], [KEY_META, meta]] as const) {
      const tmp = fileFor(her + key + '.ny');
      if (!tmp.exists) tmp.create();
      await tmp.write(JSON.stringify(verdi));
      if (!gyldig()) return;
      tmp.moveSync(fileFor(her + key), { overwrite: true });
    }
    if (l.logg.exists) l.logg.writeSync('');
  } catch {
    if (gyldig()) update({ state: 'error', current: null, message: 'Kunne ikke lagre fremdriften. Sjekk ledig plass på telefonen.' });
  }
}

/** For «Se detaljer»: det som gjenstår, og hvorfor. */
let rest: { todo: Map<string, MLAsset>; feil: Record<string, string>; utsatt: Set<string>; icloud: Set<string>; naa: string | null } = { todo: new Map(), feil: {}, utsatt: new Set(), icloud: new Set(), naa: null };
const restLyttere = new Set<() => void>();
function restEndret() { restLyttere.forEach((l) => l()); }

export async function getSettings(): Promise<BackupSettings> {
  await ensureLoaded();
  const { enabled, albumIds, wifiOnly, chargingOnly, videos, background, localOnly, allPhotos, excludedAlbumIds } = status;
  return { enabled, albumIds, wifiOnly, chargingOnly, videos, background, localOnly, allPhotos, excludedAlbumIds: excludedAlbumIds ?? [] };
}

export async function saveSettings(patch: Partial<BackupSettings>) {
  const her = prefiks;
  const next = { ...(await getSettings()), ...patch };
  if (!her || her !== prefiks) return;
  update({ ...next, state: next.enabled ? (status.state === 'off' ? 'idle' : status.state) : 'off' });
  await setJson(her + KEY_SETTINGS, next);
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

async function harWifiRute() {
  const { requireOptionalNativeModule } = require('expo-modules-core') as typeof import('expo-modules-core');
  const modul = requireOptionalNativeModule<{ harWifiRute?: () => Promise<boolean> }>('SkjoldDel');
  return (await modul?.harWifiRute?.()) === true;
}

/** Er vilkårene (Wi-Fi, lokalt nett, lading) oppfylt? Gir tilbake grunnen hvis ikke, og den lokale adressen. */
async function conditions(s: BackupSettings): Promise<{ why: string | null; lokal: string | null }> {
  let nett: NettType = await naavaerendeNett();
  let lokalUrl = nett === 'cellular' || nett === 'none' ? null : await sjekkLokal().catch(() => null);
  // Den lokale sjekken kan ha sett et nyere nett enn den første avlesningen.
  if (nett !== lokal.status.nett) nett = await naavaerendeNett();
  if (Platform.OS === 'ios') {
    const rute = await backupNett(nett, s.wifiOnly, harWifiRute);
    if (rute !== nett && !lokalUrl) lokalUrl = await lokalForBackup().catch(() => null);
    nett = rute;
  }
  let lader: boolean | null = null;
  if (s.chargingOnly) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Battery = require('expo-battery') as typeof import('expo-battery');
      const b = await Battery.getBatteryStateAsync();
      lader = b === Battery.BatteryState.CHARGING || b === Battery.BatteryState.FULL;
    } catch { /* ukjent */ }
  }
  const useLocal = lokal.status.useLocal;
  const why = hindring({ wifiOnly: s.wifiOnly, localOnly: s.localOnly, chargingOnly: s.chargingOnly, useLocal, nett, lokal: useLocal ? lokalUrl : null, lader });
  return { why, lokal: useLocal ? lokalUrl : null };
}

/** Kopi av en fil fra bildebiblioteket i appens mellomlager (iOS). Filnavnet beholder endelsen, så serveren kjenner typen. */
async function kopiTilCache(FS: typeof import('expo-file-system/legacy'), uri: string, id: string, filnavn?: string): Promise<string> {
  // iOS gir videoer en adresse med «#…» bak (f.eks. IMG_1836.MOV#YnBs…), så endelsen hentes fra filnavnet først.
  const endelse = (/\.([A-Za-z0-9]{1,5})$/.exec(filnavn ?? '')?.[1] ?? /\.([A-Za-z0-9]{1,5})(?:[?#]|$)/.exec(uri)?.[1] ?? 'bin').toLowerCase();
  const mappe = `${FS.cacheDirectory}backup/`;
  await FS.makeDirectoryAsync(mappe, { intermediates: true }).catch(() => undefined);
  const til = `${mappe}${runde}-${id.replace(/[^A-Za-z0-9_-]/g, '_')}.${endelse}`;
  await FS.deleteAsync(til, { idempotent: true }).catch(() => undefined);
  await FS.copyAsync({ from: uri, to: til });
  return til;
}

async function sha1File(uri: string): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, FileMode } = require('expo-file-system') as typeof import('expo-file-system');
  return sha1FraFil(new File(uri), FileMode);
}

type MLAsset = { uri?: string; id: string; filename: string; mediaType: string; mediaSubtypes?: string[]; creationTime: number; modificationTime: number };

/** Alle bilder og videoer i albumene du har valgt (uten duplikater). */
async function listDeviceAssets(s: BackupSettings): Promise<MLAsset[]> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
  const types = s.videos ? [ML.MediaType.photo, ML.MediaType.video] : [ML.MediaType.photo];
  const seen = new Map<string, MLAsset>();
  // Hele biblioteket: ett «album» uten filter.
  for (const album of s.allPhotos ? [undefined] : s.albumIds) {
    let after: string | undefined;
    for (;;) {
      const page = await ML.getAssetsAsync({ album, first: 500, after, mediaType: types, sortBy: [[ML.SortBy.creationTime, false]] });
      for (const a of page.assets) seen.set(a.id, a as unknown as MLAsset);
      if (!page.hasNextPage) break;
      after = page.endCursor;
    }
  }
  // Album som holdes utenfor.
  const utelatt = new Set<string>();
  for (const album of s.excludedAlbumIds ?? []) {
    let after: string | undefined;
    for (;;) {
      const page = await ML.getAssetsAsync({ album, first: 500, after, mediaType: types }).catch(() => null);
      if (!page) throw new Error('Kunne ikke kontrollere utelatte album. Backup venter.');
      for (const a of page.assets) utelatt.add(a.id);
      if (!page.hasNextPage) break;
      after = page.endCursor;
    }
  }
  return utenUtelatt([...seen.values()], utelatt).sort((a, b) => b.creationTime - a.creationTime);
}

let running: Promise<number> | null = null;
let cancelled = false;
/** Noe nytt kom mens en runde pågikk: kjør en runde til etterpå. */
let again = false;
/** Øker for hver ny runde. En gammel runde som henger, ser at den er erstattet, og stopper. */
let runde = 0;
/** Opplastingen som pågår nå, så «Stopp» og vakthunden kan avbryte den. */
let aktiv: { cancelAsync: () => Promise<void> } | null = null;
/** Ingen fremgang på så lenge: opplastingen regnes som hengt og avbrytes. */
const HENG_MS = 2 * 60_000;

const vaktNett = nettvakt(() => {
  void aktiv?.cancelAsync().catch(() => undefined);
});

export function cancelBackup() {
  cancelled = true;
  // Avbryt filen som lastes opp nå, ellers venter «Stopp» til den er ferdig (eller for alltid, hvis den henger).
  void aktiv?.cancelAsync().catch(() => undefined);
}

/**
 * Én runde med backup. `deadline` (ms) brukes i bakgrunnen, der iOS gir appen omtrent 30 sekunder.
 * Gir tilbake hvor mange filer som ble lastet opp.
 */
export function runBackup(opts: { deadline?: number; background?: boolean; manual?: boolean } = {}): Promise<number> {
  if (!api.ready) return api.load().then(() => runBackup(opts));
  if (running && Date.now() - sistLiv > HENG_MS) {
    // Runden har stått stille lenge (f.eks. fordi iOS stoppet appen midt i en opplasting): gi den opp og start på nytt.
    void aktiv?.cancelAsync().catch(() => undefined);
    aktiv = null;
    running = null;
  }
  if (running) {
    if (!opts.background) again = true;
    return running;
  }
  again = false;
  cancelled = false;
  const min = ++runde;
  const denne = doRun({ ...opts, runde: min });
  running = denne.finally(() => {
    if (runde !== min) return;
    running = null;
    if (again && !cancelled && AppState.currentState === 'active') { again = false; void runBackup(); }
  });
  return running;
}

async function doRun({ deadline, background, manual, runde: min }: { deadline?: number; background?: boolean; manual?: boolean; runde: number }): Promise<number> {
  if (Platform.OS === 'web') return 0;
  if (!prefiks || runde !== min) return 0;
  const her = prefiks;
  const s = await getSettings();
  if (runde !== min) return 0;
  if (!s.enabled) { update({ state: 'off' }); return 0; }
  // Lagringsgrensen var nådd: vent en stund før neste forsøk (med mindre du trykker «Ta backup nå»).
  const full = await getJson<{ until: number; message: string } | null>(her + KEY_FULL, null);
  if (runde !== min) return 0;
  if (full && !manual && Date.now() < full.until) { update({ state: 'error', message: full.message, current: null }); return 0; }
  if (api.demo || !api.loggedIn) { update({ state: 'waiting', message: 'Logg inn for å ta backup' }); return 0; }
  if (!s.allPhotos && !s.albumIds.length) { update({ state: 'waiting', message: 'Velg hvilke album som skal med' }); return 0; }
  if (background) lyttTilNett();
  const nettByttet = vaktNett.start();
  const { why, lokal: lokalUrl } = await conditions(s);
  if (runde !== min) return 0;
  if (nettByttet()) { update({ state: 'waiting', message: 'Sjekker nytt nett …' }); return 0; }
  if (why) { update({ state: 'waiting', message: why }); return 0; }
  const base = opplastingsAdresse(api.serverUrl, lokalUrl, lokal.status.useLocal);
  const viaLokal = base !== api.serverUrl || lokalUrl === api.serverUrl;
  const harLokale = lokal.status.kandidater.length > 0;

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const perm = await ML.getPermissionsAsync();
  if (runde !== min) return 0;
  if (!perm.granted) { update({ state: 'error', message: 'Skjold Bilder har ikke tilgang til bildene. Gi tilgang i Innstillinger.' }); return 0; }

  if (runde !== min || cancelled) return 0;
  update({ state: 'checking', ringProgress: 0, message: 'Ser etter nye bilder …', uploadedThisRun: 0, deferred: 0, current: null });
  let l: Lager;
  try {
    l = await hentLager();
  } catch {
    if (runde === min) {
      lager = null;
      update({ state: 'error', message: 'Kunne ikke lese lagret fremdrift. Prøv igjen.' });
    }
    return 0;
  }
  const { done, sums, liveDone, logg } = l;
  if (runde !== min) return 0;
  const dev = await deviceId();
  let uploaded = 0;
  let deferred = 0;
  let eldreServer = false;
  const temp = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const size = (uri: string) => { try { return new File(uri).size ?? null; } catch { return null; } };
  try {
    const all = await listDeviceAssets(s);
    if (runde !== min) return 0;
    const todo = all.filter((a) => needsBackup(a, done, liveDone));
    update({ total: all.length, backedUp: all.length - todo.length, remaining: todo.length });
    const out = () => (deadline !== undefined && Date.now() > deadline) || cancelled || nettByttet() || runde !== min;

    rest = { todo: new Map(todo.map((a) => [a.id, a])), feil: {}, utsatt: new Set(), icloud: new Set(), naa: null };
    restEndret();

    const ferdig = (id: string) => {
      rest.todo.delete(id);
      delete rest.feil[id];
      rest.utsatt.delete(id);
      rest.icloud.delete(id);
      if (rest.naa === id) rest.naa = null;
      restEndret();
    };

    // På iOS kopieres hver fil til mellomlageret før opplasting, så færre om gangen (store videoer tar plass).
    const BATCH = background ? 1 : Platform.OS === 'ios' ? 5 : 25;
    const bekreft = (a: MLAsset, sum: string, video: string | undefined, verified: Set<string>) => {
      if (!merkFunnet(a, sum, video, verified, done, liveDone, isLivePhoto)) return false;
      try {
        if (!logg.exists) logg.create();
        logg.writeSync(kvittering(a, isLivePhoto(a), all.length, status.backedUp + 1), { append: true });
      } catch {
        throw new Error('Kan ikke lagre fremdriften. Sjekk ledig plass på telefonen.');
      }
      return true;
    };
    let ustottet = 0;
    const tell = (a: MLAsset) => {
      ferdig(a.id);
      update({ ringProgress: ringAndel(todo.length, status.remaining - 1, 0, status.ringProgress ?? 0), backedUp: status.backedUp + 1, remaining: Math.max(0, status.remaining - 1), uploadedThisRun: uploaded, current: null });
    };
    for (let i = 0; i < todo.length && !out(); i += BATCH) {
      const batch = todo.slice(i, i + BATCH);
      // Ved avbrudd etter sending kan serveren ha originalen selv om kvitteringen mangler.
      // Kontroller kjente summer før vi henter noe fra iCloud eller lager en ny kopi.
      const kjente = batch.flatMap((a) => {
        const key = `${a.id}:${a.modificationTime}`;
        const sum = sums[key], video = isLivePhoto(a) ? sums[key + ':live'] : undefined;
        return sum && (!isLivePhoto(a) || video) ? [{ a, sum, video }] : [];
      });
      const hoppOver = new Set<string>();
      if (kjente.length) {
        const svar = await api.kontrollerBackup(kjente.flatMap((x) => x.video ? [x.sum, x.video] : [x.sum]));
        if (out()) break;
        for (const { a, sum, video } of kjente) {
          if (bekreft(a, sum, video, svar.verified)) {
            tell(a);
          } else if (svar.mangler && !svar.mangler.has(sum) && (!video || !svar.mangler.has(video))) {
            eldreServer = true;
            rest.feil[a.id] = 'Venter på oppdatert Bilder-server for kontroll av originalen.';
          } else continue;
          hoppOver.add(a.id);
        }
      }
      // 2. Sjekksummer
      const withFiles: { a: MLAsset; uri: string; sum: string; live?: { uri: string; sum: string; name: string } }[] = [];
      for (const a of batch) {
        if (out()) break;
        if (hoppOver.has(a.id)) continue;
        rest.naa = a.id;
        update({ current: { name: a.filename, progress: 0, steg: 'Sjekker' } });
        // Ligger originalen i iCloud, tar det tid å hente den. Vis det, så det ikke ser ut som backupen står fast.
        const treg = setTimeout(() => {
          if (runde !== min) return;
          rest.icloud.add(a.id);
          restEndret();
          update({ current: { name: a.filename, progress: 0, steg: Platform.OS === 'ios' ? 'Henter fra iCloud' : 'Henter originalen' } });
        }, 1500);
        let info: Awaited<ReturnType<typeof ML.getAssetInfoAsync>>;
        try {
          info = await ML.getAssetInfoAsync(a.id, { shouldDownloadFromNetwork: true });
        } catch {
          if (out()) break;
          rest.feil[a.id] = 'Kunne ikke hente originalen. Prøver igjen senere.';
          continue;
        } finally {
          clearTimeout(treg);
          if (runde === min && rest.icloud.delete(a.id)) restEndret();
        }
        if (out()) break;
        const original = info.localUri ?? info.uri;
        if (!original) { rest.feil[a.id] = 'Originalen er ikke tilgjengelig.'; continue; }
        // Store videoer går ikke gjennom Skjold Cloud: de venter til telefonen er hjemme.
        if (ventPaLokal(size(original), viaLokal, harLokale)) { deferred += 1; rest.utsatt.add(a.id); update({ deferred }); continue; }
        // iOS: filene i bildebiblioteket (DCIM/101APPLE …) kan bare leses, og systemets bakgrunnsopplasting når dem ikke.
        // Kopier filen til appens egen mappe først, og les og last opp kopien (den slettes etter opplasting).
        const uri = Platform.OS === 'ios' ? await kopiTilCache(FS, original, a.id, a.filename) : original;
        if (uri !== original) temp.add(uri);
        const key = `${a.id}:${a.modificationTime}`;
        const sum = sums[key] ?? (await sha1File(uri));
        sums[key] = sum;
        // Live Photo: videodelen (en midlertidig MOV-fil som expo-media-library har skrevet ut).
        const paired = isLivePhoto(a) ? info.pairedVideoAsset : null;
        let live: { uri: string; sum: string; name: string } | undefined;
        if (paired?.uri) {
          if (paired.uri !== original && paired.uri.startsWith(FS.cacheDirectory ?? 'ingen:')) temp.add(paired.uri);
          const lk = `${a.id}:${a.modificationTime}:live`;
          const ls = sums[lk] ?? (await sha1File(paired.uri).catch(() => ''));
          if (ls) { sums[lk] = ls; live = { uri: paired.uri, sum: ls, name: paired.filename || `${a.filename.replace(/\.[^.]+$/, '')}.MOV` }; }
        }
        withFiles.push({ a, uri, sum, live });
      }
      // 3. Hva har serveren allerede?
      if (out()) break;
      if (!withFiles.length) continue;
      const { verified, blocked, mangler } = await api.kontrollerBackup(withFiles.flatMap((x) => (x.live ? [x.sum, x.live.sum] : [x.sum])));
      if (out()) break;
      update({ state: 'running', message: null });
      // 4. Last opp det som mangler
      const times = new Map(withFiles.map((x) => [x.a.id, x.a.creationTime]));
      const takenAt = (deviceAssetId: string) => times.get(deviceAssetId.replace(/#live$/, '')) ?? Date.now();
      const send = async (uri: string, name: string, deviceAssetId: string, sum: string) => {
        if (out()) throw new Avbrutt();
        update({ current: { name, progress: 0 } });
        let sist = Date.now(); // siste fremgang (for vakthunden nedenfor)
        const startet = sist;
        let vist = 0;
        const task = FS.createUploadTask(`${base}/api/assets`, uri, {
          httpMethod: 'POST',
          // iOS skal heller ikke falle tilbake på mobilnett om Wi-Fi forsvinner underveis.
          ...(Platform.OS === 'ios' ? { allowsCellularAccess: !s.wifiOnly } : {}),
          uploadType: FS.FileSystemUploadType.MULTIPART,
          fieldName: 'file',
          parameters: { filename: name, device_asset_id: deviceAssetId, device_id: dev, taken_at: new Date(takenAt(deviceAssetId)).toISOString(), checksum: sum },
          headers: api.authHeaders,
          // FOREGROUND: bakgrunnsøkten i expo-file-system lages på feil tråd og krasjer appen på iOS 27
          // (ExpoAppDelegateSubscriberRepository krever hovedtråden, se TestFlight-krasj 30.11.2026). Backup i
          // bakgrunnen går via expo-background-task, som laster opp i korte økter uansett.
          sessionType: FS.FileSystemSessionType.FOREGROUND,
        }, (p) => {
          if (runde !== min || aktiv !== task || cancelled || nettByttet()) return;
          sist = Date.now();
          if (sist - vist < 100 && p.totalBytesSent < p.totalBytesExpectedToSend) return;
          vist = sist;
          const progress = p.totalBytesExpectedToSend > 0 ? Math.min(1, p.totalBytesSent / p.totalBytesExpectedToSend) : 0;
          const sekunder = sist - startet > 1000 && progress > 0
            ? Math.ceil((sist - startet) * (1 - progress) / progress / 1000) : undefined;
          update({ ringProgress: ringAndel(todo.length, status.remaining, progress, status.ringProgress ?? 0), current: { name, progress, sekunder } });
        });
        // Vakthund: kommer det ingen fremgang (eller intet svar etter siste byte) på HENG_MS, avbrytes filen.
        // Uten den kunne én hengt opplasting stoppe hele backupen med «Laster opp …» stående for alltid.
        let hengt = false;
        const vakt = setInterval(() => {
          if (Date.now() - sist > HENG_MS) { hengt = true; void task.cancelAsync().catch(() => undefined); }
        }, 10_000);
        aktiv = task;
        let res: Awaited<ReturnType<typeof task.uploadAsync>>;
        try {
          res = await task.uploadAsync();
        } finally {
          clearInterval(vakt);
          if (aktiv === task) aktiv = null;
        }
        if (hengt) throw new Error(`Opplastingen av ${name} stoppet opp. Prøver igjen neste gang.`);
        if (nettByttet() || cancelled || runde !== min) throw new Avbrutt();
        if (res?.status === 507) throw new FullError(fullMelding(res.body));
        if (res?.status === 415) throw new UstottetFiltype(name);
        if (res?.status === 413) throw new Error(`${name} er for stor for Skjold Cloud. Den lastes opp når du er hjemme.`);
        if (!res || res.status < 200 || res.status >= 300) throw new Error(`Opplastingen av ${name} feilet (${res?.status ?? 'ingen svar'}).`);
        const svar = JSON.parse(res.body);
        if (!svar?.id) throw new Error('Serveren bekreftet ikke opplastingen.');
        if (mangler) {
          mangler.delete(sum);
          return false;
        }
        if (!(await api.kontrollerBackup([sum])).verified.has(sum)) throw new Error('Serveren kunne ikke bekrefte originalen.');
        if (nettByttet() || cancelled || runde !== min) throw new Avbrutt();
        verified.add(sum);
        return !svar.duplicate;
      };
      for (const f of withFiles) {
        if (out()) break;
        rest.naa = f.a.id;
        let ny = false;
        try {
          if (mangler) {
            eldreServer = true;
            if (mangler.has(f.sum)) await send(f.uri, f.a.filename, f.a.id, f.sum);
            if (f.live && mangler.has(f.live.sum)) await send(f.live.uri, f.live.name, `${f.a.id}#live`, f.live.sum);
            rest.feil[f.a.id] = 'Venter på oppdatert Bilder-server for kontroll av originalen.';
            continue;
          }
          if (blocked.has(f.sum) || (f.live && blocked.has(f.live.sum))) {
            rest.feil[f.a.id] = 'Filen er i papirkurven eller kan ikke bekreftes på serveren.';
            continue;
          }
          if (!verified.has(f.sum)) ny = await send(f.uri, f.a.filename, f.a.id, f.sum);
          if (f.live && !verified.has(f.live.sum)) ny = await send(f.live.uri, f.live.name, `${f.a.id}#live`, f.live.sum) || ny;
          if (nettByttet() || runde !== min || cancelled) throw new Avbrutt();
          if (!bekreft(f.a, f.sum, f.live?.sum, verified)) {
            rest.feil[f.a.id] = 'Videodelen av det levende bildet mangler. Prøver igjen senere.';
            continue;
          }
          if (ny) uploaded += 1;
        } catch (e) {
          if (runde === min && !nettByttet() && !cancelled && !(e instanceof Avbrutt)) {
            rest.feil[f.a.id] = (e as Error).message;
            rest.naa = null;
            restEndret();
            if (e instanceof UstottetFiltype) {
              ustottet++;
              update({ current: null });
              // Ingen kvittering eller tell(). Filen blir liggende i «igjen».
              continue;
            }
          }
          throw e;
        } finally {
          for (const uri of [f.uri, f.live?.uri]) {
            if (uri && temp.delete(uri)) await FS.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          }
        }
        if (runde !== min) return uploaded;
        tell(f.a);
      }
      if (runde !== min) return uploaded;
      rest.naa = null;
    }
    if (runde !== min) return uploaded;
    if (nettByttet()) throw new Avbrutt();
    const finished = status.remaining === 0;
    const onlyBig = !finished && deferred > 0 && deferred >= status.remaining;
    const feil = Object.keys(rest.feil).length;
    const bareUstottet = ustottet > 0 && ustottet === status.remaining;
    const msg = finished ? null : bareUstottet
      ? `Serveren støtter ikke filtypen for ${ustottet === 1 ? 'én fil' : ustottet + ' filer'}. Se detaljer.`
      : eldreServer ? 'Oppdater Bilder-serveren for å bekrefte filene.' : feil ? `${feil} kunne ikke bekreftes. Se detaljer.` : cancelled ? 'Stoppet' : onlyBig ? (deferred === 1 ? 'Én stor video venter på lokalt nett' : `${deferred} store videoer venter på lokalt nett`) : 'Fortsetter neste gang';
    update({ state: finished ? 'done' : 'idle', message: msg, current: null, lastRun: Date.now(), ...(background ? { lastBackground: Date.now() } : {}) });
    if (full) await setJson(her + KEY_FULL, null);
    if (uploaded > 0) api.changed();
  } catch (e) {
    if (runde !== min) return uploaded; // en ny runde har tatt over; den viser status
    if (nettByttet() && !cancelled && !(e instanceof FullError)) {
      update({ state: 'waiting', message: 'Sjekker nytt nett …', current: null });
      return uploaded;
    }
    if (cancelled || e instanceof Avbrutt) {
      update({ state: 'idle', message: 'Stoppet', current: null, lastRun: Date.now() });
      return uploaded;
    }
    // Wi-Fi kan falle ut uten varsel når standardruten hele tiden er mobil.
    if (Platform.OS === 'ios' && s.wifiOnly && !(e instanceof FullError)) {
      const { why } = await conditions(s);
      if (runde !== min || cancelled) return uploaded;
      if (why) {
        update({ state: 'waiting', message: why, current: null });
        return uploaded;
      }
    }
    update({ state: 'error', message: (e as Error).message, current: null, lastRun: Date.now() });
    if (e instanceof FullError) {
      // Ikke start en ny runde av seg selv; den ville bare få 507 igjen.
      again = false;
      await setJson(her + KEY_FULL, { until: Date.now() + FULL_PAUSE_MS, message: e.message });
      return uploaded;
    }
    // Kanskje har du gått ut av hjemmenettet midt i: sjekk adressen på nytt til neste runde.
    if (viaLokal) void sjekkLokal(true).catch(() => undefined);
  } finally {
    for (const uri of temp) await FS.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    if (runde === min) {
      if (rest.naa) { rest.naa = null; restEndret(); }
      await lagreLager();
    }
  }
  return uploaded;
}

function byttKonto() {
  const neste = konto();
  if (neste === eier) return;
  cancelBackup();
  runde++;
  running = null;
  again = false;
  if (eier || !neste || neste !== api.lagretKonto) void publish('clear');
  lastWidget = 0;
  eier = neste;
  prefiks = neste ? backupPrefiks(api.serverUrl, api.user!.id) : '';
  loaded = null;
  lager = null;
  rest = { todo: new Map(), feil: {}, utsatt: new Set(), icloud: new Set(), naa: null };
  restEndret();
  update({ ...DEFAULTS, state: 'off', message: null, current: null, total: 0, remaining: 0, backedUp: 0, uploadedThisRun: 0, deferred: 0, lastRun: null, lastBackground: null });
  if (neste) void ensureLoaded();
}
api.subscribe(byttKonto);
byttKonto();

// Bakgrunnsoppgaven kan starte uten at appen først har vært åpen.
const etterNettbytte = debounce(() => {
  if (status.enabled && AppState.currentState === 'active' && !cancelled) void runBackup();
}, 4000);

function lyttTilNett() {
  startLokal(() => {
    if (status.enabled && (status.state === 'waiting' || status.remaining > 0)) etterNettbytte();
  }, () => {
    vaktNett.bytt();
    if (status.enabled && (running || status.state === 'waiting') && !cancelled) etterNettbytte();
  });
}

let listening = false;
/**
 * Mens appen er åpen: ta backup ved start, hver gang appen kommer tilbake i forgrunnen, når nettet endres
 * (f.eks. hjem på Wi-Fi), og når bildebiblioteket endres (nytt bilde tatt), med litt venting så en serie bilder blir én runde.
 */
export async function startForegroundBackup() {
  if (api.demo) return;
  if (Platform.OS === 'web') return;
  await ensureLoaded();
  await syncBackgroundTask();
  if (!listening) {
    listening = true;
    const soon = debounce(() => { if (status.enabled && AppState.currentState === 'active') void runBackup(); }, 4000);
    AppState.addEventListener('change', (st) => { if (st === 'active' && status.enabled) void runBackup(); });
    lyttTilNett();
    // iOS kan gå fra mobilnett til Wi-Fi uten et nytt varsel fra VPN-tunnelen.
    setInterval(() => {
      if (status.enabled && !running && !cancelled && AppState.currentState === 'active' &&
        status.state === 'waiting' && ['Venter på Wi-Fi', 'Venter på nett', 'Venter på lokalt nett', 'Sjekker nytt nett …'].includes(status.message ?? '')) {
        void runBackup();
      }
    }, 15_000);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
      ML.addListener(() => soon());
    } catch { /* ikke tilgjengelig */ }
  }
  if (status.enabled) void runBackup();
}

/** Er «Ta vare på bildene automatisk?» vist før? */
export async function backupOffered(): Promise<boolean> {
  return Boolean(await getJson<boolean>(prefiks + KEY_OFFERED, false));
}

export async function markBackupOffered() {
  await setJson(prefiks + KEY_OFFERED, true);
}

/**
 * Slå på backup: spør om tilgang til bildene (og varsler), velg hele biblioteket hvis ingen album er valgt,
 * og start første runde. Gir tilbake false hvis du ikke ga tilgang.
 */
export async function enableBackup(): Promise<boolean> {
  if (api.demo) return false;
  const her = prefiks;
  if (Platform.OS === 'web') return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
  const p = await ML.requestPermissionsAsync(false, ['photo', 'video']);
  if (!p.granted) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const N = require('expo-notifications') as typeof import('expo-notifications');
    await N.requestPermissionsAsync();
  } catch { /* varsler er valgfrie */ }
  const s = await getSettings();
  if (her !== prefiks) return false;
  await saveSettings({ enabled: true, ...(s.albumIds.length ? {} : { allPhotos: true }) });
  await markBackupOffered();
  void runBackup();
  return true;
}

/** Glem hva som er sjekket (neste runde sjekker alt mot serveren igjen). Sjekksummene beregnes på nytt. */
export async function resetBackup() {
  const her = prefiks;
  if (running) { cancelBackup(); await running; }
  if (!her || her !== prefiks || running) return;
  const l = await hentLager();
  if (her !== prefiks || running) return;
  tom(l.sums);
  tom(l.done);
  tom(l.liveDone);
  update({ backedUp: 0, remaining: status.total, lastRun: null });
  await lagreLager();
}

/** Det som ikke er tatt vare på ennå, med hvorfor. Er ingen runde kjørt siden appen startet, listes biblioteket. */
export async function restDetaljer(): Promise<RestRad[]> {
  if (!rest.todo.size && status.remaining > 0 && Platform.OS !== 'web') {
    const s = await getSettings();
    const { done, liveDone } = await hentLager();
    rest = { ...rest, todo: new Map((await listDeviceAssets(s)).filter((a) => needsBackup(a, done, liveDone)).map((a) => [a.id, a])) };
  }
  const hindringTekst = status.state === 'waiting' ? status.message : status.state === 'error' ? status.message : null;
  return restRader([...rest.todo.values()], { feil: rest.feil, utsatt: rest.utsatt, naa: rest.naa, hindring: hindringTekst, icloud: rest.icloud });
}

/** Lytt på endringer i lista over det som gjenstår. */
export function lyttRest(l: () => void) {
  restLyttere.add(l);
  return () => { restLyttere.delete(l); };
}
