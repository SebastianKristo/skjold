import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { openDisk } from '../../../src/components/Disks';
import { baseName, cleanPath } from '../../../src/core/paths';

/**
 * En ekstern disk (Skjold Drive Lager, f.eks. TrueNAS): `/disk?id=&name=&path=`. Filene har id `disk:<id>:<sti>`,
 * så forhåndsvisning, nedlasting og miniatyrer virker som for andre filer. Er disken av, sier serveren
 * «Disken er ikke tilkoblet».
 */
export default function DiskScreen() {
  const p = useLocalSearchParams<{ id: string; name?: string; path?: string }>();
  const id = String(p.id);
  const name = String(p.name ?? 'Disk');
  const path = cleanPath(p.path ? String(p.path) : '/');
  return (
    <FileBrowser
      title={path === '/' ? name : baseName(path)}
      kicker="Disk"
      back
      folder={path}
      rootName={name}
      load={async () => (await api.client.diskList(id, path)).entries}
      deps={[id, path]}
      filters={false}
      selectable={false}
      empty={{ icon: 'disk', title: 'Tom mappe', text: 'Last opp fra web-appen, eller legg filer rett på disken.' }}
      onBreadcrumb={(to) => openDisk({ id, name }, to)}
      onOpen={(e) => (e.type === 'folder' ? openDisk({ id, name }, e.path) : router.push({ pathname: '/fil', params: { id: e.id } }))}
    />
  );
}
