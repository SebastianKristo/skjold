import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { GlassIconButton } from '../../../src/components/Glass';
import { nativeTabs, useSidebarLayout } from '../../../src/components/layout';
import { AddButton } from '../../../src/components/Shell';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { DiskRows } from '../../../src/components/Disks';
import { IconButton } from '../../../src/components/ui';
import { baseName, cleanPath } from '../../../src/core/paths';
import { usePrefs } from '../../../src/store';

/** Filer: Min Drive og alle mappene under (`/filer?path=/Dokumenter`). Delte mapper fra andre åpnes med `?id=`. */
export default function Folder() {
  const p = useLocalSearchParams<{ path?: string; id?: string; name?: string }>();
  const prefs = usePrefs();
  const wide = useSidebarLayout(); // sidestolpen vises (ikke på iPad med systemets fanelinje)
  const id = p.id ? String(p.id) : null;
  const path = cleanPath(p.path ? String(p.path) : '/');
  const root = !id && path === '/';
  return (
    <FileBrowser
      title={id ? String(p.name ?? 'Delt mappe') : root ? 'Min Drive' : baseName(path)}
      kicker={id ? 'Delt med meg' : undefined}
      back={!root}
      folder={id ? null : path}
      load={async () => (await api.client.list(id ? { id } : path, prefs.sort, prefs.order)).entries}
      deps={[id, path]}
      top={root ? <DiskRows /> : undefined}
      empty={root ? { icon: 'drive', title: 'Min Drive er tom', text: 'Trykk + for å laste opp, skanne eller lage en mappe.' } : { icon: 'folder', title: 'Tom mappe', text: id ? undefined : 'Trykk + for å legge til noe her.' }}
      onBreadcrumb={(to) => router.push({ pathname: '/filer', params: to === '/' ? {} : { path: to } })}
      right={nativeTabs ? (
        // iOS: søk og + øverst i glass (navigasjonslaget). + legger ting i mappen du står i.
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <GlassIconButton icon="search" label="Søk" onPress={() => router.navigate('/sok')} />
          <AddButton />
        </View>
      ) : !wide ? <IconButton icon="search" label="Søk" onPress={() => router.navigate('/sok')} /> : undefined}
    />
  );
}
