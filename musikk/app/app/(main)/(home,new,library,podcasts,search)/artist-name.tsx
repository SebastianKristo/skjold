import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { Loading, T } from '../../../src/components/ui';
import { colors } from '../../../src/theme';

// Åpne en artist ut fra navnet (for sanger uten artist-id, som fra YouTube Music): finn artisten i
// biblioteket og gå dit; finnes den ikke, vis søket på navnet (med treff fra YouTube Music).
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();

export default function ArtistByName() {
  const { name = '' } = useLocalSearchParams<{ name?: string }>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    api.search(name).then((r) => {
      if (!alive) return;
      const hit = r.artists.find((a) => norm(a.name) === norm(name)) ?? r.artists[0];
      if (hit) router.replace(`/artist/${encodeURIComponent(hit.id)}` as never);
      else router.replace(`/search?q=${encodeURIComponent(name)}` as never);
    }).catch(() => alive && setMissing(true));
    return () => { alive = false; };
  }, [name]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      {missing ? <T color={colors.textDim} style={{ textAlign: 'center' }}>Fant ikke {name}.</T> : <Loading />}
    </View>
  );
}
