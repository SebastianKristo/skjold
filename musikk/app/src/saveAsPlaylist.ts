import { api } from './api';
import { success } from './haptics';
import { showMenu } from './components/Menu';
import { download } from './downloads';
import { go } from './nav';
import { toast } from './toast';
import type { DiscItem, RemoteItem } from './types';

// «Lagre som spilleliste» for topplister og YouTube-spillelister: en egen spilleliste i biblioteket ditt.
// Sangene du har kommer inn med en gang (i samme rekkefølge); de andre når Yubal har lastet dem ned.

type Item = (DiscItem | RemoteItem) & { have?: boolean; track?: { id: string; alternatives?: string[] } };

export function saveAsPlaylist(name: string, items: Item[]) {
  const songs = items.filter((x) => x.kind === 'song');
  const missing = songs.filter((x) => !x.have);
  const have = songs.length - missing.length;
  const save = async (fetchMissing: boolean) => {
    toast(`Lagrer «${name}» …`);
    try {
      const list = fetchMissing ? songs : songs.filter((x) => x.have);
      const r = await api.importPlaylist(name, list.map((x) => ({ url: x.url, title: x.title, artist: x.artist, trackIds: x.track ? [x.track.id, ...(x.track.alternatives ?? [])] : undefined })));
      success();
      if (fetchMissing) missing.forEach((x) => { if (!x.requested) download(x); });
      toast(r.pending ? `Lagret med ${r.added} sanger – ${r.pending} kommer når de er lastet ned` : `Lagret «${name}» med ${r.added} sanger`, 4000);
      go(`/playlist/${encodeURIComponent(r.playlist.id)}`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  if (!missing.length) return void save(false);
  showMenu({
    title: `Lagre «${name}» som spilleliste`,
    actions: [
      { text: `Alle ${songs.length} sangene`, icon: 'download', detail: `Laster ned ${missing.length} som mangler – de havner i lista når de er klare`, onPress: () => void save(true) },
      ...(have ? [{ text: `Bare de ${have} du har`, icon: 'check' as const, detail: 'Ingen nedlasting', onPress: () => void save(false) }] : []),
    ],
  });
}
