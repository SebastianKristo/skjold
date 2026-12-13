import { api } from '../../../src/api';
import { useSidebarLayout } from '../../../src/components/layout';
import { choose, confirm } from '../../../src/components/Dialog';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { Button } from '../../../src/components/ui';
import type { Entry } from '../../../src/core/types';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';

async function restore(ids: string[]) {
  try { await api.client.restoreTrash(ids); api.changed(); toast('Gjenopprettet'); } catch (e) { toast((e as Error).message); }
}

async function onMore(e: Entry) {
  const v = await choose(e.name, [
    { value: 'restore', label: 'Gjenopprett', icon: 'restore' },
    { value: 'delete', label: 'Slett for alltid', icon: 'trash' },
  ]);
  if (v === 'restore') await restore([e.id]);
  if (v === 'delete' && (await confirm(`Slette «${e.name}» for alltid?`, 'Dette kan ikke angres.', { ok: 'Slett for alltid', danger: true }))) {
    try { await api.client.emptyTrash([e.id]); api.changed(); api.refreshMe().catch(() => undefined); toast('Slettet for alltid'); } catch (x) { toast((x as Error).message); }
  }
}

/** Papirkurven: gjenopprett eller slett for alltid. Tømmes av serveren etter 30 dager. */
export default function Trash() {
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const count = useQuery(() => api.client.trash(), []);
  const empty = async () => {
    if (!(await confirm('Tømme papirkurven?', 'Alt i papirkurven slettes for alltid. Dette kan ikke angres.', { ok: 'Tøm papirkurven', danger: true }))) return;
    try { await api.client.emptyTrash(); api.changed(); api.refreshMe().catch(() => undefined); toast('Papirkurven er tømt'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <FileBrowser
      title="Papirkurv"
      back={!wide}
      load={() => api.client.trash()}
      deps={[]}
      keepOrder
      showPath
      onMore={(e) => void onMore(e)}
      onOpen={(e) => void onMore(e)}
      empty={{ icon: 'trash', title: 'Papirkurven er tom', text: 'Det du sletter, ligger her i 30 dager før det forsvinner.' }}
      right={count.data?.length ? <Button title="Tøm" variant="danger" small onPress={empty} /> : null}
    />
  );
}
