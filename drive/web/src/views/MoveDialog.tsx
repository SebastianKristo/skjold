import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Entry } from '../api';
import { Icon } from '../components/icons';
import { Modal, toast } from '../components/ui';

/** Velg en mappe å flytte (eller kopiere) til. Blar i Min Drive. */
export function MoveDialog({ items, copy, onClose, onDone }: { items: Entry[]; copy: boolean; onClose: () => void; onDone: () => void }) {
  const [stack, setStack] = useState<{ id: string; name: string }[]>([{ id: 'root', name: 'Min Drive' }]);
  const [folders, setFolders] = useState<Entry[]>([]);
  const cur = stack[stack.length - 1]!;
  const moving = new Set(items.map((e) => e.id));

  useEffect(() => {
    api.list(cur.id).then((r) => setFolders(r.entries.filter((e) => e.type === 'folder'))).catch(() => setFolders([]));
  }, [cur.id]);

  const go = async () => {
    try {
      for (const e of items) {
        if (copy) await api.copy(e.id, cur.id);
        else await api.move(e.id, cur.id);
      }
      toast(`${items.length === 1 ? `«${items[0]!.name}»` : `${items.length} elementer`} ${copy ? 'kopiert' : 'flyttet'} til ${cur.name}`);
      onDone();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
    }
  };

  return (
    <Modal title={copy ? 'Lag en kopi i …' : 'Flytt til …'} onClose={onClose}
      actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" onClick={() => void go()}>{copy ? 'Kopier hit' : 'Flytt hit'}</button></>}>
      <div class="velger-sti">
        {stack.length > 1 && <button class="ikonknapp" onClick={() => setStack(stack.slice(0, -1))} aria-label="Tilbake"><Icon name="back" size={18} /></button>}
        <strong>{cur.name}</strong>
      </div>
      <ul class="mappevelger">
        {folders.length === 0 && <li class="dempet">Ingen undermapper.</li>}
        {folders.map((f) => (
          <li key={f.id}>
            <button disabled={moving.has(f.id)} onClick={() => setStack([...stack, { id: f.id, name: f.name }])}>
              <Icon name="drive" fill color="#f0c46a" size={18} /> <span>{f.name}</span> <Icon name="chevron" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
