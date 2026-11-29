import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { api } from './api';
import { showMenu } from './components/Menu';
import { toast } from './toast';

// Android-appen oppdaterer seg selv: serveren henter siste APK fra GitHub, appen laster den ned og åpner
// Androids installasjonsvindu (oppdateringen beholder innloggingen hvis bygget er signert med samme nøkkel).

export const ANDROID_UPDATES = Platform.OS === 'android';
/** Byggnummeret denne appen ble laget med (GitHub Actions setter det). */
export const currentBuild = () => Number(Constants.expoConfig?.android?.versionCode ?? 0);

export type UpdateInfo = { configured: boolean; available: boolean; latest: { versionCode: number; size: number; publishedAt: string } | null; error?: string };

export async function checkAndroidUpdate(): Promise<UpdateInfo> {
  const r = await api.androidApp();
  const latest = r.latest;
  return { configured: r.configured, latest, error: r.error, available: Boolean(latest && latest.versionCode > currentBuild()) };
}

let installing = false;
/** Last ned og installer. `onProgress`: 0–1. */
export async function installAndroidUpdate(onProgress?: (p: number) => void) {
  if (!ANDROID_UPDATES || installing) return;
  installing = true;
  try {
    const dest = `${FileSystem.cacheDirectory}SkjoldMusikk-update.apk`;
    await FileSystem.deleteAsync(dest, { idempotent: true });
    const dl = FileSystem.createDownloadResumable(api.absolute('/api/app/android.apk'), dest, {}, (p) => {
      if (p.totalBytesExpectedToWrite > 0) onProgress?.(p.totalBytesWritten / p.totalBytesExpectedToWrite);
    });
    const res = await dl.downloadAsync();
    if (!res || res.status !== 200) throw new Error(`Serveren svarte ${res?.status ?? 'ikke'}`);
    const uri = await FileSystem.getContentUriAsync(res.uri);
    // FLAG_GRANT_READ_URI_PERMISSION (1): installasjonsprogrammet får lese fila.
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: uri, flags: 1, type: 'application/vnd.android.package-archive' });
  } catch (e) {
    toast(`Fikk ikke oppdatert appen: ${(e as Error).message}`);
  } finally {
    installing = false;
  }
}

/** Ved oppstart: finnes det et nyere bygg, spør om du vil oppdatere. */
export async function promptAndroidUpdate() {
  if (!ANDROID_UPDATES) return;
  const u = await checkAndroidUpdate().catch(() => null);
  if (!u?.available || !u.latest) return;
  showMenu({
    title: 'Ny versjon av Skjold Musikk',
    subtitle: `Bygg ${u.latest.versionCode} (du har ${currentBuild() || 'ukjent'}) · ${Math.round(u.latest.size / 1048576)} MB`,
    actions: [
      { text: 'Oppdater nå', icon: 'download', onPress: () => { toast('Laster ned oppdateringen …'); void installAndroidUpdate(); } },
      { text: 'Senere', icon: 'close', onPress: () => undefined },
    ],
  });
}
