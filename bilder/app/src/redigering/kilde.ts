import { Image, Platform } from 'react-native';
import { api } from '../api';

// Filene redigeringen tegner fra. Web: adressen rett fra serveren (med ?t=). Telefon: en kopi i hurtigbufferen,
// for SVG-bildet i react-native-svg kan ikke sende Authorization selv.

const lastet = new Map<string, Promise<string>>();

export function lokalKilde(id: string, kind: 'thumb' | 'preview' | 'original'): Promise<string> {
  const url = api.fileUrl(id, kind);
  if (Platform.OS === 'web') return Promise.resolve(url);
  const key = `${id}:${kind}`;
  let p = lastet.get(key);
  if (!p) {
    p = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
      const res = await FS.downloadAsync(url, `${FS.cacheDirectory}skjold-rediger-${id}-${kind}`, { headers: api.authHeaders, sessionType: FS.FileSystemSessionType.FOREGROUND });
      if (res.status >= 400) throw new Error(`Serveren svarte ${res.status}.`);
      return res.uri;
    })();
    p.catch(() => lastet.delete(key));
    lastet.set(key, p);
  }
  return p;
}

export function bildeStorrelse(uri: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => Image.getSize(uri, (w, h) => resolve({ w, h }), reject));
}

/** Web: hele filen som data-URL (et SVG-bilde som tegnes til canvas, kan ikke hente noe utenfra). */
export async function somDataUrl(url: string): Promise<string> {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`Serveren svarte ${r.status}.`);
  const blob = await r.blob();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('Kunne ikke lese bildet.'));
    fr.readAsDataURL(blob);
  });
}
