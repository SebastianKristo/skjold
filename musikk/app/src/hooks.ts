import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { sideLager } from './sideLager';
import { sideDisk } from './sideDisk';
import { useLibraryVersion } from './libraryVersion';
import { Platform, useWindowDimensions } from 'react-native';
import { api, ApiError } from './api';
import { WIDE_BREAKPOINT } from './theme';

export interface Query<T> {
  data: T | undefined;
  error: string | undefined;
  errorStatus?: number;
  loading: boolean;
  reload: () => void;
}

/** Forrige svar per nøkkel, så menyer og ark viser innholdet med en gang de åpnes. Bare i minnet. */
const svarLager = new Map<string, unknown>();
const lagerNokkel = (navn: string) => `${api.serverUrl ?? ''}|${api.user?.id ?? ''}|${navn}`;

/**
 * Enkel datahenting med lasting, feil og «last på nytt».
 * Med `husk` vises forrige svar straks mens det hentes på nytt i bakgrunnen. Svaret huskes per server og bruker.
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], enabled = true, husk?: string): Query<T> {
  const nokkel = husk ? lagerNokkel(husk) : undefined;
  const [data, setData] = useState<T | undefined>(() => (nokkel ? svarLager.get(nokkel) as T | undefined : undefined));
  const [feil, setError] = useState<Error>();
  const [loading, setLoading] = useState(enabled && data === undefined);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let alive = true;
    const huskes = nokkel !== undefined && svarLager.has(nokkel);
    // Har vi forrige svar, vises det uten lastehjul mens det nye hentes.
    setLoading(!huskes);
    setError(undefined);
    fnRef
      .current()
      .then((d) => {
        if (nokkel) {
          svarLager.set(nokkel, d);
          if (svarLager.size > 40) svarLager.delete(svarLager.keys().next().value!);
        }
        if (alive) setData(d);
      })
      .catch((e: Error) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error: feil?.message, errorStatus: feil instanceof ApiError ? feil.status : undefined, loading, reload };
}

/**
 * Søk og filtre: treffene hører til `nokkel` og vises ikke under et annet ord. Med `skriver` blir de stående mens du
 * skriver videre på (eller visker ut deler av) samme ord, så lista ikke blinker.
 */
export function useSvar<T>(nokkel: string, last: () => Promise<T>, deps: unknown[] = [], enabled = true, skriver = true): Query<T> {
  const q = useQuery(async () => ({ nokkel, svar: await last() }), [nokkel, ...deps], enabled);
  const fra = q.data?.nokkel;
  const samme = fra !== undefined && (fra === nokkel || (skriver && !q.error && Boolean(fra) && Boolean(nokkel) && (nokkel.startsWith(fra) || fra.startsWith(nokkel))));
  return { ...q, data: samme ? q.data!.svar : undefined };
}

export function bibliotekLager(version: number) {
  // Samme konto hjemme og ute: et bytte mellom lokal og ekstern adresse henter på nytt uten å tømme siden.
  const konto = api.externalUrl || api.localUrl || api.serverUrl;
  const eier = JSON.stringify([konto, api.user?.id, !!api.demo, api.token]);
  const cache = sideLager(konto, eier, version,
    () => (Platform.OS !== 'web' && api.user && api.token && !api.demo ? sideDisk(`${konto}|${api.user.id}`, api.token) : undefined));
  return { cache, eier };
}

// Vis forrige svar med én gang, men hent alltid oppdatert innhold ved åpning.
export function useLibraryPage<T>(key: string, load: () => Promise<T>, enabled = true) {
  const version = useLibraryVersion();
  const { cache, eier } = bibliotekLager(version);
  const q = useQuery(async () => {
    const data = await cache.hent(key, load, api.serverUrl);
    return { key, eier, data };
  }, [key, cache, version, api.serverUrl], enabled);
  // Har biblioteket fått noe nytt, blir det som vises stående til det nye svaret er her.
  const current = q.data?.key === key && q.data.eier === eier ? q.data : undefined;
  const preview = !current ? cache.les<T>(key) : undefined;
  // `preview`: siden oppdateres av seg selv. Da skal ikke «dra for å oppdatere» vises.
  const [dratt, settDratt] = useState(false);
  useEffect(() => { if (!q.loading) settDratt(false); }, [q.loading]);
  const { reload: hent } = q;
  const reload = useCallback(() => { settDratt(true); hent(); }, [hent]);
  return { ...q, reload, data: current?.data ?? preview, preview: preview !== undefined || (q.loading && !dratt) };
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
