import { toast } from './toast';
import { useSyncExternalStore } from 'react';
import { ytDirekte } from './ytDirekteValg';
import { api } from './api';
import { player } from './player';
import type { RemoteItem, Track } from './types';

// Det du har trykket «last ned» på, delt mellom alle skjermer (så søket husker det når du kommer tilbake).
export type DownloadState = 'idle' | 'busy' | 'queued' | 'error';

const state = new Map<string, DownloadState>();
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

export function useDownloads() {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
  return {
    stateOf: (item: RemoteItem): DownloadState => state.get(item.url) ?? (item.requested ? 'queued' : 'idle'),
    errorOf: (item: RemoteItem) => errors.get(item.url),
  };
}

/** Send en sang eller et album fra YouTube Music til Yubal, som legger det inn i Navidrome. */
/** Trykket på «last ned» i denne økta (så knappen kan vise at den er i kø, i stedet for å forsvinne). */
export const tappedNow = (item: RemoteItem) => state.has(item.url);

export async function download(item: RemoteItem) {
  const cur = state.get(item.url);
  if (cur === 'busy' || cur === 'queued' || item.requested) return;
  state.set(item.url, 'busy');
  errors.delete(item.url);
  emit();
  try {
    await api.yubalFetch(item.url, { title: item.title, artist: item.artist, kind: item.kind });
    state.set(item.url, 'queued');
  } catch (e) {
    state.set(item.url, 'error');
    errors.set(item.url, (e as Error).message);
  }
  emit();
}

const videoIdOf = (url: string) => url.match(/[?&]v=([\w-]{11})/)?.[1] ?? url.match(/youtu\.be\/([\w-]{11})/)?.[1] ?? null;

/** En sang fra YouTube Music som spillbar sang: lyden går via Klang-serveren (yt-dlp). */
export function youtubeTrack(item: RemoteItem): Track | null {
  const id = videoIdOf(item.url);
  if (!id) return null;
  return {
    id: `youtube:${id}`,
    sourceId: 'youtube',
    title: item.title,
    artist: item.artist,
    durationMs: item.durationMs ?? undefined,
    coverId: item.thumbnail,
    url: api.absolute(`/api/yt/stream/${id}`),
  };
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();

/** Finn sangen i ditt eget bibliotek (samme tittel og artist), hvis den finnes nå. */
async function findInLibrary(title: string, artist: string): Promise<Track | null> {
  const r = await api.search(`${title} ${artist}`.trim(), false);
  const a = norm(artist).split(' ')[0] ?? '';
  return r.tracks.find((t) => norm(t.title) === norm(title) && (!a || norm(t.artist).includes(a))) ?? null;
}

/**
 * Spill en sang du ikke har, rett fra YouTube Music, og be Yubal laste den ned samtidig.
 * Neste gang ligger den i Navidrome, og søket velger din egen kopi i stedet.
 */
export async function playFromYouTube(item: RemoteItem, liste: RemoteItem[] = [item]) {
  const t = youtubeTrack(item);
  const id = t?.id.slice('youtube:'.length);
  // Serveren er nede: telefonen henter lyden selv. Resten av treffene legges i køen, for miksen lages på serveren.
  if (t && api.utenServer) {
    if (!await ytDirekte.klar(t.id, 8000, true)) return toast('Serveren er nede, og telefonen fikk ikke lyden fra YouTube. Prøv en annen sang eller vent litt.', 6000);
    const ko = liste.flatMap((x) => youtubeTrack(x) ?? []);
    return player.playList(ko, Math.max(0, ko.findIndex((x) => x.id === t.id)));
  }
  // Start oppslaget av lydstrømmen på serveren med en gang, mens vi sjekker biblioteket.
  if (id) api.ytWarm([id]);
  // Lastet ned i mellomtiden? Spill din egen kopi – men vent ikke lenge på svaret.
  const local = item.kind === 'song'
    ? await Promise.race([findInLibrary(item.title, item.artist).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 150))])
    : null;
  if (local) return player.playList([local], 0);
  if (!t || !id) return download(item);
  if (item.kind === 'song') download(item);
  // Spill med en gang (som i YouTube Music-appen): strømmen på serveren venter på det samme oppslaget.
  // Går det ikke (YouTube avviser), lastes lyden ned på serveren og spilles derfra; feil vises som melding.
  player.playList([t], 0);
  api.ytPrepare(id).catch((e) => toast(`Fikk ikke spilt fra YouTube Music: ${(e as Error).message}. Se Innstillinger → YouTube Music.`));
}
