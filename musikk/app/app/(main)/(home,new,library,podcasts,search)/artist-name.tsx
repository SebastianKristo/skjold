import { useFarger } from '../../../src/tema';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { ErrorView, Loading } from '../../../src/components/ui';

// Åpne en artist ut fra navnet (for sanger uten artist-id, som fra YouTube Music): finn artisten i
// biblioteket og gå dit; finnes den ikke, vis søket på navnet (med treff fra YouTube Music).
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();

export default function ArtistByName() {
  const colors = useFarger();
  const { name = '' } = useLocalSearchParams<{ name?: string }>();
  const [feil, setFeil] = useState('');
  const [forsok, setForsok] = useState(0);
  useEffect(() => {
    let alive = true;
    setFeil('');
    api.search(name).then((r) => {
      if (!alive) return;
      const hit = r.artists.find((a) => norm(a.name) === norm(name));
      if (hit) router.replace(`/artist/${encodeURIComponent(hit.id)}` as never);
      else router.replace(`/search?q=${encodeURIComponent(name)}` as never);
    }).catch((e: Error) => { if (alive) setFeil(e.message); });
    return () => { alive = false; };
  }, [name, forsok]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      {feil ? <ErrorView message={feil} onRetry={() => setForsok((n) => n + 1)} /> : <Loading />}
    </View>
  );
}
