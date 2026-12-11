import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import { useStabler } from './stabler';
import type { GridBucket } from './components/PhotoGrid';
import type { Asset, Bucket } from './types';

/**
 * Tidslinjen: først bare månedene med antall (rask, også med 100 000 bilder), så bildene i hver
 * måned når den kommer til syne. Hentes på nytt når noe endres (favoritt, arkiv, sletting).
 * Stabler: med «Slå sammen like bilder» på vises bare forsidebildet i hver stabel (med antall). `alleBilder` viser
 * alle hver for seg (når du velger bilder til et album).
 */
export function useTimeline(opts: { alleBilder?: boolean } = {}) {
  const version = useSyncExternalStore((f) => api.subscribe(f), () => api.version);
  const valgt = useStabler();
  const stacks = valgt && !opts.alleBilder;
  const [buckets, setBuckets] = useState<Bucket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Record<string, Asset[]>>({});
  const loaded = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    // Ny visning (stabler av eller på): månedene som var lastet, hentes på nytt under.
    api.buckets({ stacks })
      .then((b) => {
        if (!alive) return;
        setBuckets(b.filter((x) => x.count > 0).sort((a, c) => (a.bucket < c.bucket ? 1 : -1)));
        setError(null);
        // Hent månedene som allerede var lastet på nytt.
        for (const k of loaded.current) {
          api.bucket(k, { stacks }).then((assets) => alive && setData((d) => ({ ...d, [k]: assets }))).catch(() => undefined);
        }
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [version, stacks]);

  const loadBucket = useCallback((key: string) => {
    loaded.current.add(key);
    api.bucket(key, { stacks })
      .then((assets) => setData((d) => ({ ...d, [key]: assets })))
      .catch(() => { loaded.current.delete(key); });
  }, [stacks]);

  const grid: GridBucket[] = (buckets ?? []).map((b) => ({ key: b.bucket, count: b.count, assets: data[b.bucket] }));
  const lookup = useCallback((id: string) => {
    for (const k in data) { const a = data[k].find((x) => x.id === id); if (a) return a; }
    return undefined;
  }, [data]);

  return { buckets: grid, loading: buckets === null && !error, error, loadBucket, lookup };
}
