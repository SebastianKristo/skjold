import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';
import { confirm } from '../../../src/components/Dialog';
import { Button } from '../../../src/components/ui';
import { plural } from '../../../src/format';
import { select, toast } from '../../../src/store';

/** Papirkurven: legg tilbake eller tøm. */
export default function Trash() {
  const empty = async () => {
    if (!(await confirm('Tømme papirkurven?', 'Bildene slettes for godt fra serveren. Det kan ikke angres.', { ok: 'Tøm papirkurven', danger: true }))) return;
    try { await api.emptyTrash(); toast('Papirkurven er tømt'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <AssetListScreen
      title="Papirkurv"
      load={() => api.trash()}
      empty="Papirkurven er tom"
      emptyIcon="trash"
      emptyText="Det du sletter, ligger her i 30 dager før det forsvinner."
      right={<Button title="Tøm" variant="danger" small icon="trash" onPress={empty} />}
      actions={() => [
        {
          icon: 'restore', label: 'Legg tilbake',
          run: async (ids) => {
            try { await api.restoreTrash(ids); select.clear(); toast(`La tilbake ${plural(ids.length, 'bilde', 'bilder')}`); } catch (e) { toast((e as Error).message); }
          },
        },
      ]}
    />
  );
}
