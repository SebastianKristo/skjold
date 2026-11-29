import { router } from 'expo-router';
import type { Playlist } from './types';

// «Velg spilleliste»-arket (app/pick-playlist.tsx): den som åpner det, får svaret tilbake her.
type Pick = { title: string; subtitle?: string; current?: string | null; onPick: (p: Playlist) => void };
let pending: Pick | null = null;

export function pickPlaylist(p: Pick) {
  pending = p;
  router.push('/pick-playlist');
}
export const pendingPick = () => pending;
