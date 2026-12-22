import { CastContext, MediaPlayerState, type CastSession, type MediaQueueItem } from 'react-native-google-cast';
import { api } from '../api';
import { IS_MAC } from '../../modules/klang-airplay';
import type { OutputStatus, Track } from '../types';

// Chromecast (iPhone, iPad og Android; ikke Mac-appen): køen sendes til Chromecasten som spiller lyden selv fra Skjold-serveren.
// Chromecasten får bare et vindu av køen (maks 100 sanger) fra «base», som Skjold-enhetene.

export const CHROMECAST = !IS_MAC;

const WINDOW = 100;
let loaded: Track[] = [];
let base = 0;

async function session(): Promise<CastSession> {
  const s = await CastContext.getSessionManager().getCurrentCastSession();
  if (!s) throw new Error('Ingen Chromecast er tilkoblet');
  return s;
}
const client = async () => (await session()).client;

const typeOf = (t: Track) => {
  if (t.id.startsWith('youtube:')) return 'audio/mp4';
  const sfx = (t.quality?.codec ?? '').toLowerCase();
  if (sfx.includes('flac') || t.quality?.lossless) return 'audio/flac';
  if (sfx.includes('m4a') || sfx.includes('aac') || sfx.includes('mp4')) return 'audio/mp4';
  if (sfx.includes('ogg') || sfx.includes('opus')) return 'audio/ogg';
  return 'audio/mpeg';
};

function item(t: Track): MediaQueueItem {
  const cover = t.coverId ? api.coverUrl(t.coverId, 600) : undefined;
  return {
    autoplay: true,
    preloadTime: 10,
    mediaInfo: {
      contentUrl: t.url ? api.fresh(t.url) : api.streamUrl(t.id),
      contentType: typeOf(t),
      streamType: 'buffered' as never,
      streamDuration: t.durationMs ? t.durationMs / 1000 : undefined,
      metadata: { type: 'musicTrack', title: t.title, artist: t.artist, albumTitle: t.album, images: cover ? [{ url: cover }] : [] },
    },
  };
}

async function load(startIndex: number, startTime = 0) {
  const c = await client();
  await c.loadMedia({ queueData: { items: loaded.map(item), startIndex }, startTime, autoplay: true });
}

export const chromecast = {
  async play(queue: Track[], index: number, pos = 0) {
    base = Math.max(0, index);
    loaded = queue.slice(base, base + WINDOW);
    await load(0, pos);
    return { base };
  },
  async add(t: Track, next: boolean) {
    const c = await client();
    const st = await c.getMediaStatus();
    const items = st?.queueItems ?? [];
    const cur = items.findIndex((x) => x.itemId === st?.currentItemId);
    const before = next ? items[cur + 1]?.itemId : undefined;
    await c.queueInsertItem(item(t), before);
    if (next && cur >= 0) loaded.splice(cur + 1, 0, t);
    else loaded.push(t);
  },
  async control(action: string, value?: number) {
    const s = await session();
    const c = s.client;
    switch (action) {
      case 'play': return c.play();
      case 'pause': return c.pause();
      case 'next': return c.queueNext();
      case 'previous': return c.queuePrev();
      case 'seek': return c.seek({ position: value ?? 0 });
      case 'volume': return s.setVolume(Math.max(0, Math.min(1, (value ?? 0) / 100)));
      case 'index': return load(Math.max(0, Math.min(loaded.length - 1, value ?? 0)));
      default: return undefined;
    }
  },
  async status(): Promise<OutputStatus> {
    const s = await session();
    const st = await s.client.getMediaStatus();
    const pos = (await s.client.getStreamPosition().catch(() => null)) ?? st?.streamPosition ?? 0;
    const items = st?.queueItems ?? [];
    const i = items.findIndex((x) => x.itemId === st?.currentItemId);
    const vol = await s.getVolume().catch(() => 1);
    return {
      playing: st?.playerState === MediaPlayerState.PLAYING || st?.playerState === MediaPlayerState.BUFFERING || st?.playerState === MediaPlayerState.LOADING,
      positionSec: pos,
      durationSec: st?.mediaInfo?.streamDuration ?? 0,
      index: Math.max(0, i),
      volume: Math.round(vol * 100),
    };
  },
  /** Avslutt Cast-økta (Chromecasten stopper). */
  disconnect: () => CastContext.getSessionManager().endCurrentSession(true).catch(() => undefined),
  /** Systemets Cast-dialog: velg Chromecast, Google Nest-høyttaler eller TV. */
  showDialog: () => void CastContext.showCastDialog().catch(() => undefined),
};

// Oppdagelse er adskilt fra økten. Bare et aktivt valg skal flytte avspillingen.
export function finnCast(oppdater: (liste: import('../types').Output[]) => void) {
  if (!CHROMECAST) return;
  const dm = CastContext.getDiscoveryManager();
  let ferdig = false;
  let endret = false;
  const vis = (enheter: import('react-native-google-cast').Device[]) => {
    if (!ferdig) oppdater(enheter.filter(d => d.deviceId).map(d => ({
      id: 'cast:' + d.deviceId, kind: 'chromecast', name: d.friendlyName || d.modelName || 'Chromecast',
      model: d.modelName || 'Google Cast', connected: true, playing: false, lan: true,
    })));
  };
  void dm.startDiscovery().catch(() => {});
  const sub = dm.onDevicesUpdated(liste => { endret = true; vis(liste); });
  void dm.getDevices().then(liste => { if (!endret) vis(liste); }).catch(() => {});
  return () => { ferdig = true; sub.remove(); };
}

export async function velgCast(id: string) {
  if (!await CastContext.getSessionManager().startSession(id.slice('cast:'.length))) chromecast.showDialog();
}
