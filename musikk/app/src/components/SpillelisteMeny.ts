import { api } from '../api';
import { bumpLibrary } from '../libraryVersion';
import { go } from '../nav';
import { offline, OFFLINE_SUPPORTED } from '../offline';
import { shareItem } from '../share';
import { mangler } from '../spillelisteValg';
import { toast } from '../toast';
import type { Playlist } from '../types';
import { showMenu, type MenuAction, type MenuState } from './Menu';

const vis = (valg: MenuState) => showMenu({ ...valg, quickStyle: 'tiles' });
const jobber = new Set<string>();

async function utfør(id: string, jobb: () => Promise<void>) {
  if (jobber.has(id)) return toast('Jobber allerede med denne listen');
  jobber.add(id);
  try { await jobb(); }
  catch (e) { toast(e instanceof Error ? e.message : 'Prøv igjen senere'); }
  finally { jobber.delete(id); }
}

export function spillelisteMeny(p: Playlist, lister: Playlist[], flytt: (plass: number) => void) {
  const plass = lister.findIndex(l => l.id === p.id);
  const mål = lister.filter(l => l.id !== p.id && l.sourceId === p.sourceId && !l.smart);
  const lagret = offline.collectionStatus('playlist', p.id);
  const hode = { coverId: p.coverId ?? null, seed: p.id };
  const slåSammen = (liste: Playlist) => vis({
    ...hode, title: 'Slå sammen med «' + liste.name + '»?', subtitle: 'Bare nye sanger kopieres. Du beholder «' + p.name + '».',
    actions: [
      { text: 'Slå sammen', icon: 'plus', onPress: () => void utfør(liste.id, async () => {
        const [fra, til] = await Promise.all([api.playlist(p.id), api.playlist(liste.id)]);
        const nye = mangler(fra.tracks, til.tracks);
        if (!nye.length) return toast('Alle sangene finnes allerede i listen');
        toast('Legger til ' + nye.length + ' sanger …');
        let antall = 0;
        try {
          for (const sang of nye) {
            await api.changePlaylist(liste.id, sang, true);
            antall++;
          }
        } catch {
          throw Error('La til ' + antall + ' av ' + nye.length + '. Prøv igjen for å fortsette.');
        } finally { bumpLibrary(); }
        toast('La til ' + antall + ' i «' + liste.name + '»');
      }) },
      { text: 'Avbryt', icon: 'close', onPress: () => {} },
    ],
  });
  const quick: MenuAction[] = [
    { text: 'Velg sanger', icon: 'check', onPress: () => go('/playlist/' + encodeURIComponent(p.id) + '?velg=1') },
  ];
  if (OFFLINE_SUPPORTED) quick.push({
    text: lagret ? 'Fjern nedlasting' : 'Last ned', icon: 'download', active: !!lagret,
    onPress: () => {
      if (lagret) return vis({ ...hode, title: 'Fjern «' + p.name + '» fra enheten?', subtitle: api.lokal ? 'Spillelisten beholdes på telefonen.' : 'Spillelisten beholdes på serveren.', actions: [
        { text: 'Fjern nedlasting', icon: 'trash', destructive: true, onPress: () => offline.removeCollection('playlist', p.id) },
        { text: 'Avbryt', icon: 'close', onPress: () => {} },
      ] });
      void utfør(p.id, async () => {
        const full = await api.playlist(p.id);
        if (!full.tracks.length) return toast('Spillelisten er tom');
        offline.saveCollection('playlist', full, full.tracks);
        toast('Lagt til i Nedlastet');
      });
    },
  });
  quick.push({ text: 'Del', icon: 'share', onPress: () => void shareItem({ kind: 'playlist', title: p.name, coverId: p.coverId }) });
  const actions: MenuAction[] = [
    { text: 'Slå sammen', icon: 'plusCircle', detail: 'Kopier til en annen spilleliste', onPress: () => {
      if (!mål.length) return toast('Du trenger en annen redigerbar spilleliste i samme kilde');
      vis({ title: 'Slå sammen med', subtitle: p.name, actions: mål.map(l => ({
        text: l.name, detail: (l.trackCount ?? 0) + ' sanger', icon: 'list', onPress: () => slåSammen(l),
      })) });
    } },
    { text: 'Flytt', icon: 'sort', detail: 'Endre plass i Bibliotek på denne enheten', onPress: () => vis({
      title: 'Flytt «' + p.name + '»', subtitle: 'Velg ny plass', actions: lister.map((l, i) => ({
        text: (i + 1) + '. ' + l.name, icon: i === plass ? 'check' : 'sort', active: i === plass, onPress: () => flytt(i),
      })),
    }) },
  ];
  if (!p.smart) actions.push({ text: 'Slett spilleliste', destructive: true, icon: 'trash', onPress: () => vis({
    ...hode, title: 'Slett «' + p.name + '»?', subtitle: 'Spillelisten slettes fra ' + p.sourceId + '. Sangene beholdes.',
    actions: [
      { text: 'Slett spilleliste', icon: 'trash', destructive: true, onPress: () => void utfør(p.id, async () => {
        await api.deletePlaylist(p.id);
        offline.removeCollection('playlist', p.id);
        bumpLibrary();
        toast('Spillelisten er slettet');
      }) },
      { text: 'Avbryt', icon: 'close', onPress: () => {} },
    ],
  }) });
  vis({ ...hode, title: p.name, subtitle: (p.trackCount ?? 0) + ' sanger · ' + p.sourceId, quick, actions });
}
