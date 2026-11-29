import { useEffect, useState } from 'react';
import { player } from './player';
import { getItem, setItem } from './storage';
import type { Track } from './types';

// «Fortsett spillelisten» (som i YouTube Music): husker hvilken sang du var på i en spilleliste.
type Saved = { trackId: string; title: string; artist: string; positionSec: number; at: number };
const KEY = (id: string) => `klang.resume.${id}`;

let ctx: { id: string; ids: Set<string> } | null = null;
let lastWrite = 0;

/** Kalles når du starter avspilling fra en spilleliste. */
export function playingFromPlaylist(id: string, tracks: Track[]) {
  ctx = { id, ids: new Set(tracks.map((t) => t.id)) };
}

player.subscribe(() => {
  if (!ctx) return;
  const st = player.state;
  const t = st.queue[st.index];
  if (!t) return;
  if (!ctx.ids.has(t.id)) { ctx = null; return; } // spiller noe annet nå
  if (Date.now() - lastWrite < 5000 && st.positionSec > 2) return;
  lastWrite = Date.now();
  const v: Saved = { trackId: t.id, title: t.title, artist: t.artist, positionSec: st.positionSec, at: Date.now() };
  setItem(KEY(ctx.id), JSON.stringify(v));
});

export function useResume(id: string | undefined) {
  const [v, setV] = useState<Saved | null>(null);
  useEffect(() => {
    if (!id) return;
    getItem(KEY(id)).then((x) => { try { setV(x ? JSON.parse(x) : null); } catch { setV(null); } });
  }, [id]);
  return v;
}
