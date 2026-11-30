import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { choose, confirm, prompt } from '../../../src/components/Dialog';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { IconButton } from '../../../src/components/ui';
import { FOLDER_COLORS } from '../../../src/core/color';
import type { Entry } from '../../../src/core/types';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';

/** Ett prosjekt (`/prosjekt?id=`): filene og mappene i det, med «Fjern fra prosjektet» ved flervalg. */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pid = String(id);
  const q = useQuery(() => api.client.project(pid), [pid]);
  const p = q.data;

  const menu = async () => {
    if (!p) return;
    const v = await choose(p.name, [
      { value: 'rename', label: 'Gi nytt navn', icon: 'edit' },
      { value: 'color', label: 'Endre farge', icon: 'palette' },
      { value: 'delete', label: 'Slett prosjektet', icon: 'trash', subtitle: 'Filene blir der de er' },
    ]);
    try {
      if (v === 'rename') { const name = await prompt('Nytt navn', { initial: p.name, ok: 'Lagre' }); if (name) { await api.client.editProject(p.id, { name }); api.changed(); } }
      if (v === 'color') {
        const c = await choose('Farge', FOLDER_COLORS.filter((x) => x.color).map((x) => ({ value: x.color!, label: x.name + (x.color === p.color ? ' ✓' : ''), icon: 'project' as const, color: x.color! })));
        if (c) { await api.client.editProject(p.id, { color: c }); api.changed(); }
      }
      if (v === 'delete' && (await confirm(`Slette «${p.name}»?`, 'Bare prosjektet slettes. Filene og mappene blir der de er.', { ok: 'Slett prosjektet', danger: true }))) {
        await api.client.deleteProject(p.id); api.changed(); toast('Prosjektet er slettet');
        if (router.canGoBack()) router.back(); else router.replace('/prosjekter');
      }
    } catch (x) { toast((x as Error).message); }
  };

  const remove = async (list: Entry[]) => {
    try { await api.client.removeFromProject(pid, list.map((e) => e.id)); api.changed(); toast('Fjernet fra prosjektet'); } catch (x) { toast((x as Error).message); }
  };

  return (
    <FileBrowser
      title={p?.name ?? 'Prosjekt'}
      kicker="Prosjekt"
      back
      load={async () => (await api.client.project(pid)).entries}
      deps={[pid]}
      showPath
      empty={{ icon: 'project', title: 'Prosjektet er tomt', text: 'Trykk ⋯ på en fil eller mappe og velg «Legg i prosjekt».' }}
      right={<IconButton icon="more" label="Mer for prosjektet" onPress={() => void menu()} />}
      extraActions={[{ icon: 'close', label: 'Fjern', run: remove }]}
    />
  );
}
