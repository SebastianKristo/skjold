import { router } from 'expo-router';
import { api } from './api';
import { toast } from './toast';
import type { Track } from './types';

// Sangen(e) som skal inn i en spilleliste. Holdes her i stedet for i adressen (hele sporobjekter).
let pending: Track[] = [];

export function openAddToPlaylist(t: Track | Track[]) {
  pending = Array.isArray(t) ? t : [t];
  if (pending.length) router.push('/add-to-playlist');
}

export const pendingTracks = () => pending;
/** Én sang (bakoverkompatibelt). */
export const pendingTrack = () => pending[0] ?? null;

const ytUrl = (t: Track) => (t.id.startsWith('youtube:') ? `https://music.youtube.com/watch?v=${t.id.slice('youtube:'.length)}` : null);

/**
 * Legg en sang i en spilleliste. Sanger fra YouTube Music (som du ikke har ennå) lastes ned med Yubal
 * og havner i lista av seg selv når nedlastingen er ferdig.
 */
export async function addTrackTo(playlistId: string, t: Track) {
  const url = ytUrl(t);
  if (!url) return api.changePlaylist(playlistId, t, true);
  const r = await api.addPending(playlistId, { url, title: t.title, artist: t.artist });
  if (r.pending) {
    api.yubalFetch(url, { title: t.title, artist: t.artist, kind: 'song' }).catch(() => undefined);
    setTimeout(() => toast(`«${t.title}» lastes ned og havner i lista når den er klar`, 3600), 2700);
  }
  return r;
}
