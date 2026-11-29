import { useEffect, useState } from 'react';
import { api } from '../api';
import type { PodcastVideo, Track } from '../types';

// Finn (og husk) videoen til episoden som spilles, så «Video»-knappen bare vises når den finnes.
const cache = new Map<string, PodcastVideo | null>();

export function usePodcastVideo(t: Track | undefined | null) {
  const key = t?.podcast?.guid;
  const [video, setVideo] = useState<PodcastVideo | null>(key ? cache.get(key) ?? null : null);
  useEffect(() => {
    if (!t?.podcast || !key) return setVideo(null);
    if (cache.has(key)) return setVideo(cache.get(key) ?? null);
    let alive = true;
    api.podcastVideo(t).then((r) => {
      cache.set(key, r.video);
      if (alive) setVideo(r.video);
    }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return video;
}

export function rememberVideo(guid: string, v: PodcastVideo | null) {
  cache.set(guid, v);
}
