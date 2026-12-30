import { useCallback, useMemo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';
import { api } from './api';
import { TWO_COLUMNS, WIDE } from './theme';

/** Tegn på nytt når innloggingen eller brukeren endres. */
export function useApiVersion() {
  return useSyncExternalStore(
    (fn) => api.subscribe(fn),
    () => `${api.ready}|${api.loggedIn}|${api.version}|${api.user?.id ?? ''}|${api.user?.ring ?? ''}|${api.user?.used_bytes ?? ''}`,
  );
}

export interface Query<T> {
  data: T | undefined;
  error: string | null;
  /** Selve feilen (f.eks. ApiError 423 når mappen er låst). */
  feil?: unknown;
  loading: boolean;
  reload: () => void;
}

/** Hent data, og hent på nytt når deps eller innholdet endres (api.changed()). */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], enabled = true): Query<T> {
  // Et nytt søk eller en ny mappe skal aldri arve resultater fra forrige visning.
  const key = useMemo(() => ({}), [...deps, enabled]);
  const [result, setResult] = useState<{ key: object; data: T }>();
  const [failedKey, setFailedKey] = useState<object>();
  const [error, setError] = useState<string | null>(null);
  const [feil, setFeil] = useState<unknown>(null);
  const [loading, setLoading] = useState(enabled);
  const [tick, setTick] = useState(0);
  const version = useSyncExternalStore((f) => api.subscribe(f), () => api.version);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    fnRef.current()
      .then((d) => { if (alive) { setResult({ key, data: d }); setError(null); setFeil(null); } })
      .catch((e: Error) => { if (alive) { setFailedKey(key); setError(e.message || 'Noe gikk galt.'); setFeil(e); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, version, enabled]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return {
    data: result?.key === key ? result.data : undefined,
    error: failedKey === key ? error : null, feil: failedKey === key ? feil : null,
    loading: enabled && (loading || (result?.key !== key && failedKey !== key)), reload,
  };
}

export function useIsWide() {
  const { width } = useWindowDimensions();
  return width >= WIDE;
}

/** iPad liggende, store nettbrett og web: lista og forhåndsvisningen side om side. */
export function useTwoColumns() {
  const { width } = useWindowDimensions();
  return width >= TWO_COLUMNS;
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms === null) return;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}
