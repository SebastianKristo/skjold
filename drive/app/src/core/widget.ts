import type { Entry, HomeData } from './types';

export interface WidgetItem {
  id: string; name: string; kind: string; detail: string;
}
export interface Snapshot {
  scope: string;
  state: 'login' | 'private' | 'ready' | 'offline' | 'loading';
  pins: WidgetItem[];
  files: WidgetItem[];
}
export const blank = (state: Snapshot['state'], scope = ''): Snapshot => ({ scope, state, pins: [], files: [] });
export const visible = (e: Entry) => !!e.id && !e.locked && !e.encrypted && !e.trashed_at;
const reason = { opened: 'Åpnet', edited: 'Endret', uploaded: 'Lastet opp', shared: 'Delt' };

function item(e: Entry, detail: string): WidgetItem {
  const kind = e.type === 'folder' ? 'folder' : /\.pdf$/i.test(e.name) ? 'pdf'
    : /\.(xlsx?|ods|csv)$/i.test(e.name) ? 'sheet' : /\.(pptx?|odp)$/i.test(e.name) ? 'slides'
    : e.mime?.startsWith('image/') ? 'photo' : 'doc';
  return { id: e.id, name: e.name.slice(0, 128), kind, detail };
}

export function snapshot(scope: string, home: HomeData): Snapshot {
  return {
    scope, state: 'ready',
    pins: home.pins.filter(visible).slice(0, 3).map(e => item(e, e.type === 'folder' ? 'Festet mappe' : 'Festet fil')),
    files: home.files.filter(visible).slice(0, 5).map(e => {
      const time = new Date(e.reason_at || e.mtime);
      const date = time.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });
      return item(e, reason[e.reason] + ' ' + date);
    }),
  };
}

export function offlineSnapshot(previous: Snapshot, available: (id: string) => boolean): Snapshot {
  return { ...blank('offline', previous.scope),
    files: previous.files.filter(f => available(f.id)).map(f => ({ ...f, detail: 'Lagret på enheten' })) };
}

export function permitted(s: Snapshot, scope: string, id: string) {
  return !!scope && s.scope === scope && [...s.files, ...s.pins].some(f => f.id === id);
}
