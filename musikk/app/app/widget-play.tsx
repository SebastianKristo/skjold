import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../src/api';
import { episodeKey } from '../src/widgetLayout';
import { episodeTrack } from '../src/podcast';
import { player } from '../src/player';
import { offline } from '../src/offline';
import { Loading } from '../src/components/ui';
import { toast } from '../src/toast';

// Slå opp innhold hos innlogget bruker. Ingen lydadresse eller påloggingsdata fra URL-en.
export default function WidgetPlay() {
  const { episode, album } = useLocalSearchParams<{ episode?: string; album?: string }>();
  useEffect(() => {
    let active = true;
    if (!api.loggedIn) return;
    const play = async () => {
      if (album) {
        const tracks = await api.album(album).then(a => a.tracks, () => offline.collection('album', album)?.tracks);
        if (!tracks?.length) throw new Error();
        if (active) await player.playList(tracks, 0, { context: album });
      } else {
        const home = await api.podcasts();
        if (!active) return;
        const e = home.latest.find(item => episodeKey(item) === episode);
        if (!e) throw new Error();
        const track = episodeTrack(e);
        if (player.current?.id !== track.id) await player.playList([track], 0);
        else if (!player.state.playing) await player.toggle();
      }
      if (active) router.replace('/player');
    };
    void play().catch(() => {
      if (!active) return;
      toast(album ? 'Kunne ikke spille albumet.' : 'Kunne ikke åpne episoden. Velg en episode i Media.');
      router.replace(album ? '/' : '/podcasts');
    });
    return () => { active = false; };
  }, [album, episode]);
  return <Loading />;
}
