import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { api } from './api';
import { player } from './player';
import { getItem, setItem } from './storage';
import type { Track } from './types';

// Data til widgetene: det som spilles nå og «Hør på nytt». iPhone/iPad/Mac får det via App Group
// (WidgetKit), Android/Samsung via react-native-android-widget (src/androidWidget).

export type WidgetItem = { kind: 'album' | 'playlist' | 'track'; id: string; title: string; subtitle?: string; cover?: string };
export type WidgetData = {
  nowPlaying: { title: string; artist: string; cover?: string; playing: boolean; podcast?: boolean } | null;
  recent: WidgetItem[];
  updatedAt: number;
};

const KEY = 'klang.widget';
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{ setWidgetData?: (json: string) => void }>('KlangAirplay') : null;

let data: WidgetData = { nowPlaying: null, recent: [], updatedAt: 0 };
let timer: ReturnType<typeof setTimeout> | null = null;
getItem(KEY).then((v) => { try { if (v) data = { ...data, ...JSON.parse(v) }; } catch { /* */ } });

const coverOf = (id?: string | null) => (id ? api.coverUrl(id, 300) : undefined);

function flush() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    data.updatedAt = Date.now();
    const json = JSON.stringify(data);
    setItem(KEY, json);
    try { native?.setWidgetData?.(json); } catch { /* appen er ikke bygget med widgetene ennå */ }
    if (Platform.OS === 'android') {
      const { refreshAndroidWidgets } = await import('./androidWidget');
      refreshAndroidWidgets(data).catch(() => undefined);
    }
  }, 600);
}

export function widgetData() {
  return data;
}

/** Fra Hjem: albumene og spillelistene du har hørt på sist. */
export function setWidgetRecent(items: WidgetItem[]) {
  const next = items.slice(0, 8).map((x) => ({ ...x, cover: x.cover && !/^https?:/.test(x.cover) ? coverOf(x.cover) : x.cover }));
  if (JSON.stringify(next) === JSON.stringify(data.recent)) return;
  data.recent = next;
  flush();
}

// Utlogget: tøm widgetene. Omslagsadressene der har innloggingsnøkkelen, og «Hør på nytt» viser hva du har hørt.
let varInnlogget = api.loggedIn;
api.subscribe(() => {
  if (varInnlogget && !api.loggedIn && (data.nowPlaying || data.recent.length)) {
    data = { nowPlaying: null, recent: [], updatedAt: 0 };
    lastKey = '';
    flush();
  }
  varInnlogget = api.loggedIn;
});

let lastKey = '';
player.subscribe(() => {
  const st = player.state;
  const t: Track | undefined = st.queue[st.index];
  const key = t ? `${t.id}|${st.playing}` : '';
  if (key === lastKey) return;
  lastKey = key;
  data.nowPlaying = t ? { title: t.title, artist: t.artist, cover: coverOf(t.coverId), playing: st.playing, podcast: Boolean(t.podcast) } : null;
  flush();
});
