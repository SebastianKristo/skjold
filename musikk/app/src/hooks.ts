import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { sideLager } from './sideLager';
import { useLibraryVersion } from './libraryVersion';
import { Platform, useWindowDimensions } from 'react-native';
import { api } from './api';
import { WIDE_BREAKPOINT } from './theme';

export interface Query<T> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  reload: () => void;
}

/** Enkel datahenting med lasting, feil og «last på nytt». */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], enabled = true): Query<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(enabled);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(undefined);
    fnRef
      .current()
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}

// Vis forrige svar med én gang, men hent alltid oppdatert innhold ved åpning.
export function useLibraryPage<T>(key: string, load: () => Promise<T>, enabled = true) {
  const version = useLibraryVersion();
  const cache = Platform.OS !== 'web' ? sideLager(api.serverUrl, api.token, version) : undefined;
  const q = useQuery(async () => {
    const data = await (cache ? cache.hent(key, load) : load());
    return { key, cache, data };
  }, [key, cache, version], enabled);
  const current = q.data?.key === key && q.data.cache === cache ? q.data : undefined;
  const preview = !current && !q.error ? cache?.les<T>(key) : undefined;
  return { ...q, data: current?.data ?? preview, preview: preview !== undefined };
}

export function useAuth() {
  return useSyncExternalStore(
    (fn) => api.subscribe(fn),
    () => `${api.ready}|${api.loggedIn}|${api.serverUrl}|${api.user?.id}|${api.user?.skjold_session}`,
  );
}

// Bruk den smale sidemenyen på Android helt opp til den brede spillervisningen.
export function useIsWide() {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function formatDuration(ms?: number | null): string {
  if (!ms || ms < 0) return '';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'God natt';
  if (h < 10) return 'God morgen';
  if (h < 17) return 'God dag';
  return 'God kveld';
}
