import { Platform, Share } from 'react-native';
import { api } from './api';
import { toast } from './toast';

// Del en sang, et album, en spilleliste eller en artist: helst YouTube Music-lenken,
// ellers en delingsside på serveren med omslag og lenker til Spotify, Apple Music og YouTube Music.
export async function shareItem(item: { kind: 'track' | 'album' | 'playlist' | 'artist' | 'episode'; title: string; artist?: string; coverId?: string | null; image?: string | null }) {
  const text = `${item.title}${item.artist ? ` – ${item.artist}` : ''}`;
  let url: string | null = null;
  try {
    url = (await api.share(item)).url;
  } catch {
    // Uten nett: del bare teksten.
  }
  if (Platform.OS === 'web') {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (nav.share) return nav.share({ title: text, url: url ?? undefined, text: url ? undefined : text }).catch(() => undefined);
    await navigator.clipboard?.writeText(url ?? text).catch(() => undefined);
    return toast(url ? 'Lenken er kopiert' : 'Kopiert');
  }
  // iOS: url gir forhåndsvisning (omslag og tittel) i Meldinger; Android bruker message.
  await Share.share(Platform.OS === 'ios' && url ? { url, message: text } : { message: url ? `${text}\n${url}` : text }).catch(() => undefined);
}
