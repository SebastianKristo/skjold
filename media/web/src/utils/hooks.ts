import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
  setData: (updater: T | ((prev: T | undefined) => T)) => void;
}

/** Run an async loader when deps change; aborts stale requests. */
export function useAsync<T>(loader: (signal: AbortSignal) => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(undefined);
    loaderRef
      .current(ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) {
          setDataState(d);
          setLoading(false);
        }
      })
      .catch((e: Error) => {
        if (ctrl.signal.aborted || e.name === 'AbortError') return;
        setError(e);
        setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setDataState((prev) => (typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev) : updater));
  }, []);
  return { data, error, loading, reload, setData };
}

export function useDebounced<T>(value: T, delay: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function useInterval(fn: () => void, ms: number | null): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms == null) return;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** Er fanen synlig (`document.visibilityState`)? Oppdateres ved `visibilitychange`. */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} – Skjold` : 'Skjold';
  }, [title]);
}

/** Calls onHit when the sentinel element becomes visible. */
export function useIntersection(onHit: () => void, enabled: boolean, rootMargin = '600px') {
  const ref = useRef<HTMLDivElement | null>(null);
  const cb = useRef(onHit);
  cb.current = onHit;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) cb.current();
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [enabled, rootMargin]);
  return ref;
}

export function errorMessage(e: unknown): string {
  if (!e) return 'Ukjent feil';
  if (e instanceof Error) return e.message;
  return String(e);
}

/**
 * Plays a small «pop» (motion.css: .is-popping) on the element each time `value` changes – not on mount and not on
 * re-renders. Used for the favourite / played toggles.
 */
export function usePop<T extends HTMLElement>(value: unknown) {
  const ref = useRef<T>(null);
  const prev = useRef(value);
  useEffect(() => {
    if (Object.is(prev.current, value)) return;
    prev.current = value;
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.remove('is-popping');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-popping');
    const done = () => el.classList.remove('is-popping');
    el.addEventListener('animationend', done, { once: true });
    return () => el.removeEventListener('animationend', done);
  }, [value]);
  return ref;
}

/**
 * Holder noe på skjermen litt etter at det er lukket, så det rekker å gå ut (klassen `is-leaving`).
 * `exitMs` må passe med ut-animasjonen i CSS. Med «reduser bevegelse» forsvinner det med en gang.
 */
export function usePresence(open: boolean, exitMs = 150): { shown: boolean; leaving: boolean } {
  const [state, setState] = useState({ open, lingering: false });
  let lingering = state.lingering;
  // Avgjøres mens komponenten tegnes, så innholdet aldri er borte ett bilde mellom «åpen» og «på vei ut».
  if (state.open !== open) {
    lingering = !open && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setState({ open, lingering });
  }
  useEffect(() => {
    if (!lingering) return;
    const t = window.setTimeout(() => setState((s) => (s.lingering ? { ...s, lingering: false } : s)), exitMs);
    return () => window.clearTimeout(t);
  }, [lingering, exitMs]);
  return { shown: open || lingering, leaving: !open && lingering };
}
