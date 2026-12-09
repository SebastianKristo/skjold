import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { EpisodeProgress, PodcastEpisode, Track } from './types';

/**
 * Fremdrift lagret fra denne enheten mens appen er åpen. Listene som allerede er hentet viser den med en gang
 * (ellers ser det ut som om «hørt» og plassen ikke ble lagret før siden lastes på nytt).
 */
const saved = new Map<string, EpisodeProgress>();
const savedSubs = new Set<() => void>();
let savedVersion = 0;

/** Lagre fremdriften på serveren (som sender den videre til Podme) og vis den med en gang. */
export function saveEpisodeProgress(p: { guid: string; feedUrl: string; positionSec: number; durationSec?: number; completed?: boolean }) {
  const completed = p.completed ?? Boolean(p.durationSec && p.positionSec >= p.durationSec - 60);
  saved.set(p.guid, { positionSec: p.positionSec, durationSec: p.durationSec, completed, updatedAt: new Date().toISOString() });
  savedVersion++;
  savedSubs.forEach((f) => f());
  return api.podcastProgress(p).catch(() => undefined);
}

/** Det nyeste av fremdriften fra serveren og det som er lagret herfra. */
export function progressOf(e: PodcastEpisode): EpisodeProgress | null {
  const here = saved.get(e.guid);
  const there = e.progress ?? null;
  if (!here) return there;
  return there && there.updatedAt > here.updatedAt ? there : here;
}

/** Som progressOf, men tegner på nytt når noe lagres. */
export function useEpisodeProgress(e: PodcastEpisode): EpisodeProgress | null {
  useSyncExternalStore((f) => { savedSubs.add(f); return () => savedSubs.delete(f); }, () => savedVersion, () => savedVersion);
  return progressOf(e);
}

/** En episode som spillbar «sang» i spilleren. Fortsetter der du slapp, med mindre den er hørt ferdig. */
export function episodeTrack(e: PodcastEpisode, show?: { title?: string; image?: string | null }): Track {
  const p = progressOf(e);
  const resume = p && !p.completed ? p.positionSec : undefined;
  return {
    id: `podcast:${e.guid}`,
    sourceId: 'podcast',
    title: e.title,
    artist: show?.title ?? e.show ?? 'Podkast',
    album: show?.title ?? e.show,
    durationMs: e.durationSec ? e.durationSec * 1000 : undefined,
    coverId: e.image ?? show?.image ?? undefined,
    // Podme-lyd går via Klang-serveren (relativ adresse), RSS-lyd rett fra utgiveren.
    url: e.audioUrl.startsWith('/') ? api.absolute(e.audioUrl) : e.audioUrl,
    podcast: { feedUrl: e.feedUrl, guid: e.guid, resumeSec: resume, videoHint: videoLinkIn(e.description) },
  };
}

/** Hvor «artisten» peker: podkastsiden for episoder, ellers artistsiden. */
export function artistPath(t: Track): string | null {
  if (t.podcast) return `/podcast/${encodeURIComponent(t.podcast.feedUrl)}`;
  if (t.book) return `/book/${encodeURIComponent(t.book.id)}`;
  if (t.artistId) return `/artist/${encodeURIComponent(t.artistId)}`;
  // Uten artist-id (f.eks. sanger fra YouTube Music): slå opp artisten på navn.
  const name = t.artist?.split(/,| & | feat\.? | ft\.? /i)[0]?.trim();
  return name ? `/artist-name?name=${encodeURIComponent(name)}` : null;
}

export function formatEpisodeDate(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400_000);
  if (days < 1) return 'I dag';
  if (days < 2) return 'I går';
  if (days < 7) return `${days} dager siden`;
  return d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function formatEpisodeLength(sec?: number, positionSec?: number) {
  if (!sec) return '';
  const left = positionSec ? Math.max(0, sec - positionSec) : sec;
  const h = Math.floor(left / 3600);
  const m = Math.round((left % 3600) / 60);
  const txt = h ? `${h} t ${m} min` : `${m} min`;
  return positionSec ? `${txt} igjen` : txt;
}

const VIDEO_LINK = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?v=[\w-]{11}|youtu\.be\/[\w-]{11}|youtube\.com\/live\/[\w-]{11}|vgtv\.no\/video\/\d+[^\s"'<>]*|tv\.vg\.no\/video\/\d+[^\s"'<>]*)/i;
/** Første videolenke i en episodebeskrivelse. */
export function videoLinkIn(text?: string | null): string | undefined {
  return text?.match(VIDEO_LINK)?.[0].replace(/&amp;/g, '&');
}
