import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Entry, type Version } from '../api';
import { bytes, full } from '../format';
import { Icon } from '../components/icons';
import { Modal, toast } from '../components/ui';

export function VersionsDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const [list, setList] = useState<Version[] | null>(null);
  const load = () => api.versions(entry.id).then((r) => setList(r.versions)).catch(() => setList([]));
  useEffect(() => void load(), [entry.id]);

  const restore = async (v: Version) => {
    try {
      await api.restoreVersion(v.id);
      toast(`Versjonen fra ${full(v.mtime)} er gjenopprettet`);
      void load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Kunne ikke gjenopprette', { error: true });
    }
  };

  return (
    <Modal title={`Versjoner av «${entry.name}»`} onClose={onClose}>
      <p class="dempet">Når en fil endres, tas den gamle vare på (inntil 30 versjoner i 90 dager).</p>
      <ul class="versjoner">
        <li class="naa">
          <Icon name="file" size={18} />
          <span><b>Gjeldende</b><small class="dempet mono">{full(entry.mtime)} · {bytes(entry.size)}</small></span>
        </li>
        {list === null && <li class="dempet">Laster …</li>}
        {list?.length === 0 && <li class="dempet">Ingen eldre versjoner ennå.</li>}
        {list?.map((v) => (
          <li key={v.id}>
            <Icon name="history" size={18} />
            <span><b>{full(v.mtime)}</b><small class="dempet mono">lagret {full(v.created_at)} · {bytes(v.size)}</small></span>
            <a class="ikonknapp" href={`/api/files/versions/${v.id}/download`} title="Last ned"><Icon name="download" size={18} /></a>
            <button class="knapp" onClick={() => void restore(v)}>Gjenopprett</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
