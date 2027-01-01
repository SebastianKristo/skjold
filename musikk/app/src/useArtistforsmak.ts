import { useEffect } from 'react';
import { Platform } from 'react-native';
import { bibliotekLager } from './hooks';
import { Image } from 'expo-image';
import { api } from './api';
import { artistLager } from './artistLager';
import { useLibraryVersion } from './libraryVersion';

// Vent til brukeren har stoppet på albumet eller sangen. Del oppslaget med artistsiden.
export function useArtistforsmak(id?: string, vent = 350, kort = false) {
  const versjon = useLibraryVersion();
  const { serverUrl, token } = api;
  const { cache } = bibliotekLager(versjon);
  useEffect(() => {
    if (!id || !token || api.demo || !api.loggedIn) return;
    const aktiv = () => api.serverUrl === serverUrl && api.token === token && api.loggedIn;
    let avbrutt = false;
    const timer = setTimeout(() => {
      if (!aktiv()) return;
      const lager = artistLager.forBibliotek(api, versjon);
      if (lager.les(id)) return;
      // Under skriving hentes bare lokal informasjon. Artistsiden bruker samme jobb.
      const key = JSON.stringify(['artist:kort', id]);
      if (kort && cache.les(key)) return;
      const jobb = kort ? cache.hent(key, () => api.artist(id, true), serverUrl)
        : lager.hent(id, () => api.artist(id));
      void jobb.then(async a => {
        if (avbrutt || !aktiv() || (kort ? cache.les(key) : lager.les(id)) !== a) return;
        const bilde = a.discography?.thumbnail;
        const uri = bilde ? api.imageUrl(bilde, 900) : api.coverUrl(a.coverId ?? a.albums[0]?.coverId, 900);
        const last = async (url?: string) => {
          if (!url || avbrutt || !aktiv()) return;
          if (Platform.OS === 'web') await Image.prefetch(url);
          else await Image.loadAsync({ uri: url, cacheKey: api.imageKey(url) });
        };
        await last(uri).catch(() => undefined);
        const omslag = new Set(a.albums.slice(0, 3).map(al => api.coverUrl(al.coverId, 300)));
        await Promise.allSettled([...omslag].map(last));
      }).catch(() => undefined);
    }, vent);
    return () => { avbrutt = true; clearTimeout(timer); };
  }, [id, vent, versjon, serverUrl, token, kort, cache]);
}
