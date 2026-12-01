import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api/endpoints';
import type { Library } from '../api/types';
import { onLibraryChanged } from '../utils/activity';
import { useInterval } from '../utils/hooks';

interface ShellData {
  libraries: Library[] | null;
  reloadLibraries: () => void;
  /** Queued / processing offline downloads of the current user. */
  activeDownloads: number;
  refreshDownloads: () => void;
  /**
   * Øker når serveren har lagt til noe nytt (GET /api/libraries/changes, hvert 30. sekund, og med en gang når
   * aktivitetsringen ser at en skanning fant noe). Sider som viser biblioteket laster på nytt når den endres.
   */
  libraryVersion: number;
}

const Ctx = createContext<ShellData>({
  libraries: null,
  reloadLibraries: () => undefined,
  activeDownloads: 0,
  refreshDownloads: () => undefined,
  libraryVersion: 0,
});

/** Data shared by the sidebar and pages (libraries list, download badge). */
export function ShellDataProvider({ children }: { children: ReactNode }) {
  const [libraries, setLibraries] = useState<Library[] | null>(null);
  const [activeDownloads, setActive] = useState(0);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const serverVersion = useRef<number | null>(null);

  const reloadLibraries = useCallback(() => {
    api
      .libraries()
      .then((libs) => setLibraries(libs))
      .catch(() => setLibraries((l) => l ?? []));
  }, []);

  const refreshDownloads = useCallback(() => {
    api
      .downloads()
      .then((jobs) => setActive(jobs.filter((j) => j.status === 'queued' || j.status === 'processing').length))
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

  useInterval(refreshDownloads, activeDownloads > 0 ? 5000 : 30000);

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
  useEffect(checkChanges, [checkChanges]);
  useInterval(checkChanges, 30000);
  useEffect(() => onLibraryChanged(checkChanges), [checkChanges]);

  const value = useMemo(
    () => ({ libraries, reloadLibraries, activeDownloads, refreshDownloads, libraryVersion }),
    [libraries, reloadLibraries, activeDownloads, refreshDownloads, libraryVersion],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShellData(): ShellData {
  return useContext(Ctx);
}

export function libraryHref(lib: Pick<Library, 'id'>, tab?: string): string {
  return `/library/${encodeURIComponent(lib.id)}${tab ? `?tab=${tab}` : ''}`;
}
