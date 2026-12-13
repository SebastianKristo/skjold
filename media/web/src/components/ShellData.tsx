import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api/endpoints';
import type { Library } from '../api/types';
import { onLibraryChanged } from '../utils/activity';
import { useInterval, usePageVisible } from '../utils/hooks';

interface ShellData {
  libraries: Library[] | null;
  reloadLibraries: () => void;
  /** Queued / processing offline downloads of the current user. */
  activeDownloads: number;
  /** Snittet av fremdriften (0–1) på de aktive nedlastingene, null når ingen har startet ennå */
  downloadProgress: number | null;
  refreshDownloads: () => void;
  /**
   * Øker når serveren har fått noe nytt (GET /api/libraries/changes: hvert 15. sekund mens fanen er synlig, med en gang
   * når den blir synlig igjen, og når aktivitetsringen ser at en skanning fant noe). Sider som viser biblioteket laster
   * på nytt i stillhet når den endres (det som vises står til de nye dataene er hentet).
   */
  libraryVersion: number;
}

const Ctx = createContext<ShellData>({
  libraries: null,
  reloadLibraries: () => undefined,
  activeDownloads: 0,
  downloadProgress: null,
  refreshDownloads: () => undefined,
  libraryVersion: 0,
});

/** Data shared by the sidebar and pages (libraries list, download badge). */
export function ShellDataProvider({ children }: { children: ReactNode }) {
  const [libraries, setLibraries] = useState<Library[] | null>(null);
  const [activeDownloads, setActive] = useState(0);
  const [downloadProgress, setProgress] = useState<number | null>(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const serverVersion = useRef<number | null>(null);

  const reloadLibraries = useCallback(() => {
    api
      .libraries()
      // Samme liste som før: behold den gamle, så sider som avhenger av den ikke lastes på nytt ved hvert fokus
      .then((libs) => setLibraries((prev) => (prev && JSON.stringify(prev) === JSON.stringify(libs) ? prev : libs)))
      .catch(() => setLibraries((l) => l ?? []));
  }, []);

  const refreshDownloads = useCallback(() => {
    api
      .downloads()
      .then((jobs) => {
        const active = jobs.filter((j) => j.status === 'queued' || j.status === 'processing');
        setActive(active.length);
        // Fremdriften i toppfeltet: snittet av alle aktive (de som står i kø teller som 0)
        const sum = active.reduce((a, j) => a + (j.status === 'processing' ? j.progress || 0 : 0), 0);
        setProgress(active.length && sum > 0 ? Math.min(1, sum / active.length) : null);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    reloadLibraries();
    refreshDownloads();
    const onFocus = () => {
      reloadLibraries();
      refreshDownloads();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadLibraries, refreshDownloads]);

  // Nytt i biblioteket: første svar er bare utgangspunktet, deretter lastes bibliotekene og sidene på nytt ved endring
  const bump = useCallback(() => {
    setLibraryVersion((v) => v + 1);
    reloadLibraries();
  }, [reloadLibraries]);
  const checkChanges = useCallback(() => {
    api
      .libraryChanges()
      .then((c) => {
        const prev = serverVersion.current;
        serverVersion.current = c.version;
        if (prev !== null && prev !== c.version) bump();
      })
      .catch(() => undefined);
  }, [bump]);
  // Hvert 15. sekund mens fanen er synlig, ingenting mens den er skjult, og med en gang når den blir synlig igjen
  const visible = usePageVisible();
  useInterval(checkChanges, visible ? 15000 : null);
  // Nedlastingsmerket: oftere mens noe lastes ned, aldri mens fanen er skjult (fokus henter det med en gang)
  useInterval(refreshDownloads, visible ? (activeDownloads > 0 ? 5000 : 30000) : null);
  // (også første gang: det første svaret er utgangspunktet)
  useEffect(() => {
    if (visible) checkChanges();
  }, [visible, checkChanges]);
  useEffect(() => onLibraryChanged(checkChanges), [checkChanges]);

  const value = useMemo(
    () => ({ libraries, reloadLibraries, activeDownloads, downloadProgress, refreshDownloads, libraryVersion }),
    [libraries, reloadLibraries, activeDownloads, downloadProgress, refreshDownloads, libraryVersion],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShellData(): ShellData {
  return useContext(Ctx);
}

export function libraryHref(lib: Pick<Library, 'id'>, tab?: string): string {
  return `/library/${encodeURIComponent(lib.id)}${tab ? `?tab=${tab}` : ''}`;
}
