import { Platform, View, type ViewProps } from 'react-native';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { useEffect, useState, type ComponentType } from 'react';

type Props = ViewProps & { tint?: string; activeTint?: string };

/** Systemets AirPlay-knapp på iPhone og iPad (AVRoutePickerView). Andre steder: ingenting. */
let Native: ComponentType<Props> | null = null;
if (Platform.OS === 'ios') {
  try {
    Native = requireNativeView<Props>('KlangAirplay');
  } catch {
    Native = null; // appen er ikke bygget på nytt med modulen ennå
  }
}

export const AIRPLAY_AVAILABLE = Boolean(Native);

export function AirPlayButton(props: Props) {
  if (!Native) return <View {...props} />;
  return <Native {...props} />;
}

/** true når iPad-appen kjører på en Mac. */
export const IS_MAC: boolean = Platform.OS === 'ios' && Boolean(requireOptionalNativeModule<{ isMac?: boolean }>('KlangAirplay')?.isMac);

type VolumeModule = {
  getSystemVolume(): number;
  setSystemVolume(v: number): Promise<void>;
  addListener(event: 'onSystemVolume', cb: (e: { volume: number }) => void): { remove(): void };
};
const vol = Platform.OS === 'ios' && !IS_MAC ? requireOptionalNativeModule<VolumeModule>('KlangAirplay') : null;
/** Kan appen styre iPhonens/iPadens eget volum? (krever at appen er bygget med den nye modulen) */
export const SYSTEM_VOLUME = Boolean(vol?.setSystemVolume);

/** Enhetens eget volum (samme som volumknappene), og en funksjon som endrer det. null der det ikke finnes. */
export function useSystemVolume(): [number, (v: number) => void] | null {
  const [v, setV] = useState(() => {
    try { return vol?.getSystemVolume?.() ?? 0.5; } catch { return 0.5; }
  });
  useEffect(() => {
    if (!vol?.addListener) return;
    const sub = vol.addListener('onSystemVolume', (e) => setV(e.volume));
    return () => sub.remove();
  }, []);
  if (!SYSTEM_VOLUME || !vol) return null;
  return [v, (x: number) => { setV(x); void vol.setSystemVolume(x).catch(() => undefined); }];
}

const picker = Platform.OS === 'ios' ? requireOptionalNativeModule<{ showAirPlayPicker?: () => void }>('KlangAirplay') : null;
/** Kan appen åpne AirPlay-velgeren fra en egen knapp? (krever at appen er bygget med den nye modulen) */
export const AIRPLAY_PICKER = Boolean(picker?.showAirPlayPicker) && !IS_MAC;
export function showAirPlayPicker() {
  picker?.showAirPlayPicker?.();
}

type Shazam = { shazamKit?: boolean; recognizeMusic?: () => Promise<Record<string, string> | null>; cancelRecognize?: () => void };
const shazam = Platform.OS === 'ios' ? requireOptionalNativeModule<Shazam>('KlangAirplay') : null;
/** Apples ShazamKit (iPhone, iPad og Mac med iOS 17+). Ellers gjenkjenner serveren sangen. */
export const SHAZAMKIT = Boolean(shazam?.shazamKit && shazam.recognizeMusic);
export async function recognizeWithShazamKit() {
  const r = await shazam!.recognizeMusic!();
  return r ? { title: r.title ?? '', artist: r.artist ?? '', cover: r.cover || undefined, isrc: r.isrc || undefined, appleMusicUrl: r.appleMusicUrl || undefined } : null;
}
export function cancelShazamKit() {
  shazam?.cancelRecognize?.();
}

export type WatchStatus = {
  supported: boolean; activated?: boolean; paired?: boolean; installed?: boolean; reachable?: boolean;
  /** Sanger klokka har lagret. */ onWatch?: number; /** Filer på vei over til klokka. */ transferring?: number; /** Lastes ned på iPhonen først. */ downloading?: number;
};
type Watch = { watchStatus?: () => WatchStatus; watchSync?: (library: string, files: string) => void };
const watch = Platform.OS === 'ios' ? requireOptionalNativeModule<Watch>('KlangAirplay') : null;
/** Apple Watch-støtte (iPhone med WatchConnectivity). */
export const WATCH_BRIDGE = Boolean(watch?.watchStatus && watch.watchSync) && !IS_MAC;
export function watchStatus(): WatchStatus {
  try { return watch?.watchStatus?.() ?? { supported: false }; } catch { return { supported: false }; }
}
export function watchSync(library: string, files: string) {
  watch?.watchSync?.(library, files);
}
