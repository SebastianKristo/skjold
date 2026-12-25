import { useVelgModus } from './store';
import { hentUtvalg } from './velgAlle';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { manedskø } from './manedsko';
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
  const konto = useSyncExternalStore((f) => api.subscribe(f), () => JSON.stringify([api.serverUrl, api.user?.id]));
  const utvalg = JSON.stringify([konto, filter, sort, stacks]);
  const [liste, setListe] = useState<{ utvalg: string; buckets: Bucket[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Record<string, Asset[]>>({});
  const vindu = useRef<string[]>([]);
  const lastet = useRef(new Set<string>());
  const forrige = useRef(utvalg);
  const kø = useRef<ReturnType<typeof manedskø<Asset[]>> | null>(null);

  useEffect(() => {
    let alive = true;
    if (forrige.current !== utvalg) {
      forrige.current = utvalg;
      lastet.current.clear();
      vindu.current = [];
      setData({});
      setListe(null);
      setError(null);
    }
    if (!aktiv) return;
    const server = api.serverUrl, bruker = api.user?.id;
    const gyldig = () => alive && server === api.serverUrl && bruker === api.user?.id && version === api.version;
    const henter = manedskø<Asset[]>(
      async (key) => gyldig() ? api.bucket(key, { stacks, filter, sort }) : [],
      (key, assets) => {
        if (!gyldig()) return;
        lastet.current.add(key);
        setData((d) => ({ ...d, [key]: assets }));
      },
    );
    api.buckets({ stacks, filter, sort })
      .then((b) => {
        if (!gyldig()) return;
        const med = b.filter((x) => x.count > 0);
        if (!sort) med.sort((a, c) => c.bucket.localeCompare(a.bucket));
        setListe({ utvalg, buckets: med });
        setError(null);
        const finnes = new Set(med.map((b) => b.bucket));
        kø.current = henter;
        henter.visVindu(vindu.current.filter((id) => finnes.has(id)));
        henter.oppdater([...lastet.current].filter((id) => finnes.has(id)));
      })
      .catch((e: Error) => {
        if (!gyldig()) return;
        // Eksisterende måneder skal fortsatt kunne lastes hvis oppdateringen feiler.
        kø.current = henter;
        henter.visVindu(vindu.current);
        setError(e.message);
      });
    return () => { alive = false; henter.stopp(); kø.current = null; };
  }, [version, stacks, filter, sort, utvalg, aktiv]);

  const lastVindu = useCallback((ider: string[]) => {
    vindu.current = ider;
    kø.current?.visVindu(ider);
  }, []);
  const buckets = liste?.utvalg === utvalg ? liste.buckets : null;
  const grid = useMemo<GridBucket[]>(() => (buckets ?? []).map((b) => ({
    key: b.bucket, count: b.count, previews: b.previews, days: b.days, assets: data[b.bucket],
  })), [buckets, data]);
  // Flervalg trenger også type og favorittstatus for måneder utenfor vinduet.
  const valgte = useMemo(() => new Map<string, Asset>(), [utvalg, version]);
  const velger = useVelgModus();
  useEffect(() => { if (!velger) valgte.clear(); }, [velger, valgte]);
  const lookup = useCallback((id: string) => {
    if (valgte.has(id)) return valgte.get(id);
    for (const b of grid) { const a = b.assets?.find((x) => x.id === id); if (a) return a; }
    return undefined;
  }, [grid, valgte]);

  const hentAlle = async (aktivt: () => boolean) => {
    const bilder = await hentUtvalg(grid, key => api.bucket(key, { stacks, filter, sort }),
      () => aktivt() && api.version === version && forrige.current === utvalg);
    valgte.clear();
    for (const bilde of bilder) valgte.set(bilde.id, bilde);
    return bilder.map(bilde => bilde.id);
  };
  return { hentAlle, buckets: grid, loading: buckets === null && !error, error, lastVindu, lookup };
}
