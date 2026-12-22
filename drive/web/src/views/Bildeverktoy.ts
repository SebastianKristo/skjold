import '../../vendor/bilder/shared/viewer.css';
import '../../vendor/bilder/shared/viewer.js';
import '../../vendor/bilder/shared/editor.js';
import { api, type Entry } from '../api';
import { kind } from '../format';

type Bilde = { name: string; url: string };
interface Bildevisning {
  open(options: {
    items: Bilde[];
    index: number;
    onAction: (action: string, item: Bilde) => void;
    onSave: (data: Blob, name: string, item: Bilde) => void;
    onClose: () => void;
  }): () => void;
}
declare global {
  interface Window { SkjoldPhoto?: Bildevisning }
}

function egetBilde(e: Entry) {
  return e.type === 'file' && kind(e) === 'image' && !e.trashed_at && !e.locked && !e.encrypted &&
    !e.owner && !e.id.startsWith('disk:') && (!e.role || e.role === 'owner');
}

export function visBilde(entry: Entry, list: Entry[], actions: {
  share: (entry: Entry) => void;
  trash: (entry: Entry) => void;
  upload: (file: File, folder: string) => void;
  close: () => void;
}) {
  const viewer = window.SkjoldPhoto;
  if (!viewer || !egetBilde(entry)) return;
  const photos = list.filter(egetBilde);
  if (!photos.some(e => e.id === entry.id)) photos.unshift(entry);
  const items = photos.map(e => ({ url: api.inline(e.id), name: e.name }));
  const byUrl = new Map(items.map((item, i) => [item.url, photos[i]]));
  const close = viewer.open({
    items, index: photos.findIndex(e => e.id === entry.id),
    onClose: actions.close,
    onAction(action, item) {
      const file = byUrl.get(item.url);
      if (!file) return;
      if (action === 'share') {
        close();
        actions.share(file);
      } else if (action === 'delete' && confirm('Flytte «' + file.name + '» til papirkurven?')) {
        close();
        actions.trash(file);
      }
    },
    onSave(data, name, item) {
      const file = byUrl.get(item.url);
      if (!file) return;
      // Vis opplastingen og eventuelle feil i den vanlige Drive-køen.
      close();
      // Vanlig opplasting oppdaterer filer med samme navn. Lag en egen kopi per lagring.
      const tid = new Date().toISOString().replace(/[:.]/g, '-');
      const kopi = name.replace(/(\.[^.]+)$/, ' ' + tid + '$1');
      actions.upload(new File([data], kopi, { type: data.type }), file.parent_id ?? 'root');
    },
  });
  return close;
}
