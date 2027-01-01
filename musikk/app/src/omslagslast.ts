import { Image, type ImageRef } from 'expo-image';
import { Platform } from 'react-native';
import { api } from './api';
import { Omslagsminne } from './omslagsminne';

const minne = new Omslagsminne<ImageRef>();
const aktive = new Set<string>();
let runde = 0;

export function tomOmslag() {
  runde++;
  aktive.clear();
  minne.tom();
}

export function varmtOmslag(uri: string) {
  return minne.les(uri);
}

export async function varmOmslag(uri: string) {
  if (aktive.has(uri) || minne.les(uri)) return;
  const nr = runde;
  aktive.add(uri);
  try {
    if (Platform.OS === 'web') {
      await Image.prefetch(uri);
    } else {
      const bilde = await Image.loadAsync({ uri, cacheKey: api.imageKey(uri) });
      if (runde !== nr || bilde.isAnimated) return;
      const skala = bilde.scale || 1;
      minne.legg(uri, bilde, 4 * bilde.width * bilde.height * skala * skala);
    }
  } catch { /* Visningen kan prøve igjen når sangen starter. */ }
  finally { if (nr === runde) aktive.delete(uri); }
}
