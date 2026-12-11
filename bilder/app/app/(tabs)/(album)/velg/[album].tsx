import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useBottomInset } from '../../../../src/components/layout';
import { PhotoGrid } from '../../../../src/components/PhotoGrid';
import { Button, Header, Loading } from '../../../../src/components/ui';
import { plural } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';
import { select, toast, useSelection } from '../../../../src/store';
import { colors } from '../../../../src/theme';
import { useTimeline } from '../../../../src/timeline';

/** Velg bilder fra tidslinjen og legg dem i et album. */
export default function PickForAlbum() {
  const { album } = useLocalSearchParams<{ album: string }>();
  const a = useQuery(() => api.album(album), [album]);
  // Alle bildene hver for seg (ikke stabler), så du kan velge akkurat de du vil ha i albumet.
  const t = useTimeline({ alleBilder: true });
  const sel = useSelection();
  const bottom = useBottomInset();

  useEffect(() => {
    select.start();
    return () => select.clear();
  }, []);

  const add = async () => {
    const ids = [...sel.ids];
    try {
      await api.addToAlbum(album, ids);
      toast(`La ${plural(ids.length, 'bilde', 'bilder')} i «${a.data?.name ?? 'albumet'}»`);
      select.clear();
      router.back();
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header back kicker="Legg til i" title={a.data?.name ?? 'Album'} large={false} />
      {t.loading ? <Loading /> : <PhotoGrid buckets={t.buckets} loadBucket={t.loadBucket} />}
      <View style={[s.bar, { bottom: bottom + 12 }]}>
        <Button title={sel.ids.size ? `Legg til ${plural(sel.ids.size, 'bilde', 'bilder')}` : 'Trykk på bildene du vil ha med'} disabled={!sel.ids.size} onPress={add} icon="plus" />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { position: 'absolute', left: 16, right: 16, alignItems: 'center', shadowColor: colors.bgDeep, shadowOpacity: 0.6, shadowRadius: 12 },
});
