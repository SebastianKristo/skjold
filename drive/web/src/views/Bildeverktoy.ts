import { bekreft } from '../components/bekreft';
import '../../vendor/bilder/shared/viewer.css';
import './Bildeverktoy.css';
import '../../vendor/bilder/shared/viewer.js';
import '../../vendor/bilder/shared/editor.js';
import { api, type Entry } from '../api';
import { kind } from '../format';

type Bilde = { name: string; url: string; fav: boolean };
interface Bildevisning {
  open(options: {
    items: Bilde[];
    index: number;
    onFavorite: (item: Bilde, next: boolean) => Promise<boolean>;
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
  favorite: (entry: Entry, next: boolean) => Promise<boolean>;
  link: (entry: Entry) => void;
  project: (entry: Entry) => void;
  move: (entry: Entry) => void;
  copy: (entry: Entry) => void;
  rename: (entry: Entry) => void;
  share: (entry: Entry) => void;
  trash: (entry: Entry) => void;
  upload: (file: File, folder: string) => void;
  close: () => void;
}) {
  const viewer = window.SkjoldPhoto;
  if (!viewer || !egetBilde(entry)) return;
  const photos = list.filter(egetBilde);
  if (!photos.some(e => e.id === entry.id)) photos.unshift(entry);
  const items = photos.map(e => ({ url: api.inline(e.id), name: e.name, fav: !!e.starred }));
  const byUrl = new Map(items.map((item, i) => [item.url, photos[i]]));
  const close = viewer.open({
    items, index: photos.findIndex(e => e.id === entry.id),
    onClose: actions.close,
    async onFavorite(item, next) {
      const file = byUrl.get(item.url);
      return file ? actions.favorite(file, next) : item.fav;
    },
    async onAction(action, item) {
      const file = byUrl.get(item.url);
      if (!file) return;
      if (action === 'share' || action === 'link' || action === 'project' ||
          action === 'move' || action === 'copy' || action === 'rename') {
        close();
        actions[action](file);
      } else if (action === 'delete' && await bekreft('Flytte «' + file.name + '» til papirkurven?', 'Flytt til papirkurven')) {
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
