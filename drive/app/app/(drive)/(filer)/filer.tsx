import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { GlassIconButton } from '../../../src/components/Glass';
import { FoldNy } from '../../../src/components/Fold';
import { useFoldLayout, useNativeTabs, useSidebarLayout } from '../../../src/components/layout';
import { AddButton } from '../../../src/components/Shell';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { DiskRows } from '../../../src/components/Disks';
import { IconButton } from '../../../src/components/ui';
import { baseName, cleanPath } from '../../../src/core/paths';
import { material } from '../../../src/theme';
import { enqueue, takePhoto } from '../../../src/uploads';
import { toast, usePrefs } from '../../../src/store';

/** Filer: Min Drive og alle mappene under (`/filer?path=/Dokumenter`). Delte mapper fra andre åpnes med `?id=`. */
export default function Folder() {
  const p = useLocalSearchParams<{ path?: string; id?: string; name?: string }>();
  const prefs = usePrefs();
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (iPad, nettbrett og web)
  const nativeTabs = useNativeTabs();
  const fold = useFoldLayout();
  const id = p.id ? String(p.id) : null;
  const path = cleanPath(p.path ? String(p.path) : '/');
  const root = !id && path === '/';
  // Låst mappe som er åpen: linja «Låst opp … Lås nå» øverst.
  const [laast, setLaast] = useState<{ id: string; name: string; for: string } | null>(null);
  return (
    <FileBrowser
      title={id ? String(p.name ?? 'Delt mappe') : root ? 'Min Drive' : baseName(path)}
      kicker={id ? 'Delt med meg' : undefined}
      back={!root}
      folder={id ? null : path}
      load={async () => {
        const r = await api.client.list(id ? { id } : path, prefs.sort, prefs.order);
        setLaast(r.folder.locked ? { id: r.folder.id, name: r.folder.name, for: path } : null);
        return r.entries;
      }}
      laast={laast && laast.for === path ? laast : null}
      deps={[id, path]}
      top={root ? <DiskRows /> : undefined}
      empty={root ? { icon: 'drive', title: 'Min Drive er tom', text: 'Trykk + for å laste opp, skanne eller lage en mappe.' } : { icon: 'folder', title: 'Tom mappe', text: id ? undefined : 'Trykk + for å legge til noe her.' }}
      onBreadcrumb={(to) => router.push({ pathname: '/filer', params: to === '/' ? {} : { path: to } })}
      right={fold && !id ? <FoldNy dir={path} /> : nativeTabs ? (
        // iPhone (systemets fanelinje): søk og + øverst i glass. + legger ting i mappen du står i.
        // Bred iPad har søk og «Ny» i sidepanelet og i kapselen.
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <GlassIconButton icon="search" label="Søk" onPress={() => router.navigate('/sok')} />
          <AddButton />
        </View>
      ) : !wide ? (
        <>
          {material && !id && <IconButton icon="camera" label="Ta bilde og last opp" onPress={() => {
            takePhoto().then(bilder => enqueue(path, bilder)).catch((e: Error) => toast(e.message));
          }} />}
          <IconButton icon="search" label="Søk" onPress={() => router.navigate('/sok')} />
        </>
      ) : undefined}
    />
  );
}
