import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import { useStabler } from './stabler';
import { useBibliotekFilter } from './bibliotekFilter';
import { sporring } from './bibliotekFilterLogikk';
import type { GridBucket } from './components/PhotoGrid';
import type { Asset, Bucket } from './types';

/**
 * Tidslinjen: først bare månedene med antall (rask, også med 100 000 bilder), så bildene i hver
 * måned når den kommer til syne. Hentes på nytt når noe endres (favoritt, arkiv, sletting).
 * Stabler: med «Slå sammen like bilder» på vises bare forsidebildet i hver stabel (med antall). `alleBilder` viser
 * alle hver for seg (når du velger bilder til et album).
 * Filter og sortering (`filtrert`): valget under søkefeltet i Søk (bibliotekFilter.ts). Bytter du, hentes
 * tidslinjen på nytt fra toppen. Hjem bruker det ikke: der vises alle bildene, nyeste først.
 * `aktiv: false`: hent ingenting (Søk trenger tidslinjen bare når et filter er valgt uten søkeord).
 */
export function useTimeline(opts: { alleBilder?: boolean; filtrert?: boolean; aktiv?: boolean } = {}) {
  const aktiv = opts.aktiv !== false;
  const version = useSyncExternalStore((f) => api.subscribe(f), () => api.version);
  const valgt = useStabler();
  const stacks = valgt && !opts.alleBilder;
  const fv = useBibliotekFilter();
  const { filter, sort } = opts.filtrert ? sporring(fv) : {};
  const utvalg = `${filter ?? ''}|${sort ?? ''}`;
  const forrige = useRef(utvalg);
  /** Utvalget nå: svar som kommer etter at du har byttet filter, kastes. */
  const gjeldende = useRef(utvalg);
  gjeldende.current = utvalg;
  const [buckets, setBuckets] = useState<Bucket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Record<string, Asset[]>>({});
  const loaded = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    // Nytt filter eller ny sortering: start på nytt (andre måneder eller sider, og andre bilder i dem).
    if (forrige.current !== utvalg) {
      forrige.current = utvalg;
      loaded.current = new Set();
      setData({});
      setBuckets(null);
      setError(null);
    }
    if (!aktiv) return () => { alive = false; };
    // Ny visning (stabler av eller på): månedene som var lastet, hentes på nytt under.
    api.buckets({ stacks, filter, sort })
      .then((b) => {
        if (!alive) return;
        const med = b.filter((x) => x.count > 0);
        // Nyeste først (standard): sorter selv, som før. Ellers står de i rekkefølgen serveren gir.
        setBuckets(sort ? med : med.sort((a, c) => (a.bucket < c.bucket ? 1 : -1)));
        setError(null);
        // Hent månedene som allerede var lastet på nytt.
        for (const k of loaded.current) {
          api.bucket(k, { stacks, filter, sort }).then((assets) => { if (alive && gjeldende.current === utvalg) setData((d) => ({ ...d, [k]: assets })); }).catch(() => undefined);
        }
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [version, stacks, filter, sort, utvalg, aktiv]);

  const loadBucket = useCallback((key: string) => {
    loaded.current.add(key);
    const u = utvalg;
    api.bucket(key, { stacks, filter, sort })
      .then((assets) => { if (gjeldende.current === u) setData((d) => ({ ...d, [key]: assets })); })
      .catch(() => { loaded.current.delete(key); });
  }, [stacks, filter, sort, utvalg]);

  const grid: GridBucket[] = (buckets ?? []).map((b) => ({ key: b.bucket, count: b.count, assets: data[b.bucket] }));
  const lookup = useCallback((id: string) => {
    for (const k in data) { const a = data[k].find((x) => x.id === id); if (a) return a; }
    return undefined;
  }, [data]);

  return { buckets: grid, loading: buckets === null && !error, error, loadBucket, lookup };
}
