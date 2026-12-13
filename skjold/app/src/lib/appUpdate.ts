// Oppdatering av selve Android-appen fra GitHub Releases (skjold-v*-utgivelser med en .apk som vedlegg).
// iOS- og nettversjonen kan ikke oppdatere seg selv; der vises bare en lenke.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { REPO, cmpVersion, fetchSkjoldReleases } from './api';

interface AppUpdaterPlugin {
  getInfo(): Promise<{ versionName: string; versionCode: number }>;
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<void>;
  downloadAndInstall(o: { url: string }): Promise<void>;
  addListener(ev: 'progress', cb: (e: { percent: number }) => void): Promise<PluginListenerHandle>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');
export const canSelfUpdate = Capacitor.getPlatform() === 'android';

export interface AppRelease { tag: string; version: string; name: string; date: string; apkUrl: string; apkSize: string; pageUrl: string; prerelease: boolean }

/** Nyeste skjold-v*-utgivelse som har en APK (betaer tas med bare når includePre). */
export async function fetchLatestAppRelease(includePre: boolean): Promise<AppRelease | null> {
  // skjold først, pult-forsterker som reserve; høyeste versjon med en APK vinner
  for (const rel of await fetchSkjoldReleases(10000)) {
    const tag = String(rel['tag_name'] ?? '');
    if (rel['prerelease'] && !includePre) continue;
    const apk = ((rel['assets'] as { name: string; browser_download_url: string; size: number }[]) ?? []).find((a) => a.name.endsWith('.apk'));
    if (!apk) continue;
    return {
      tag, version: tag.replace(/^skjold-v/, ''), name: String(rel['name'] || tag), date: String(rel['published_at'] ?? '').slice(0, 10),
      apkUrl: apk.browser_download_url, apkSize: (apk.size / 1048576).toFixed(1).replace('.', ',') + ' MB',
      pageUrl: String(rel['html_url'] ?? `https://github.com/${REPO}/releases`), prerelease: !!rel['prerelease']
    };
  }
  return null;
}

export async function installedAppVersion(): Promise<string> {
  if (!canSelfUpdate) return '';
  try { return (await AppUpdater.getInfo()).versionName; } catch { return ''; }
}

export function isNewer(rel: AppRelease, installed: string): boolean {
  return !!installed && cmpVersion(rel.version, installed) > 0;
}
