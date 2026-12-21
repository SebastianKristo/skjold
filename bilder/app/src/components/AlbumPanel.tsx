import { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { leggIValgtAlbum } from '../actions';
import { api } from '../api';
import { plural } from '../format';
import { useQuery } from '../hooks';
import { select, useSelection } from '../store';
import { uttrykk as u } from '../theme';
import { AssetImage } from './Thumb';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { IconButton, Loading, T } from './ui';

export function AlbumPanel({ bredde, lukk }: { bredde: number; lukk: () => void }) {
  const { ids } = useSelection();
  const q = useQuery(() => api.albums(), []);
  const [sok, settSok] = useState('');
  const [lagrer, settLagrer] = useState(false);
  const bunn = useSafeAreaInsets().bottom;
  async function velg(id: string) {
    if (lagrer || !ids.size) return;
    settLagrer(true);
    try {
      if (await leggIValgtAlbum([...ids], id, q.data ?? [])) {
        lukk();
        if (select.state().ids === ids) select.clear();
      }
    } finally { settLagrer(false); }
  }
  return <View style={{ position: 'absolute', top: 68, right: 10, bottom: bunn + 102, width: bredde, backgroundColor: u.panel, borderRadius: 28, padding: 14, gap: 9 }}>
    <View style={s.rad}>
      <T size={20} weight="bold" color={u.tekst} style={{ flex: 1 }}>Legg i album</T>
      <IconButton icon="close" label="Lukk" color={u.tekst} onPress={lukk} />
    </View>
    <FlatList keyboardShouldPersistTaps="handled" style={{ borderRadius: 18 }} contentContainerStyle={{ gap: 3 }}
      data={q.data?.filter(a => a.name.toLowerCase().includes(sok.trim().toLowerCase())) ?? []}
      keyExtractor={a => a.id}
      ListHeaderComponent={<>
        <View style={[s.rad, { backgroundColor: u.rad, paddingHorizontal: 12, borderRadius: 26 }]}>
          <Icon name="search" size={21} color={u.tekst} />
          <TextInput style={{ flex: 1, color: u.tekst, minHeight: 48 }} accessibilityLabel="Søk i album" placeholder="Søk i album" placeholderTextColor={u.dempet} value={sok} onChangeText={settSok} />
        </View>
        <Pressable accessibilityRole="button" style={[s.rad, s.knapp, { marginVertical: 9 }]} disabled={lagrer} onPress={() => void velg('__nytt')}>
          <Icon name="plus" size={21} color={u.lys} /><T color={u.lys} weight="semibold">Nytt album</T>
        </Pressable>
      </>}
      ListEmptyComponent={q.loading ? <Loading /> : q.error ? <Pressable onPress={q.reload}><T color={u.feil}>Kunne ikke hente album. Prøv igjen</T></Pressable> : <T color={u.dempet}>Ingen album funnet</T>}
      renderItem={({ item: a }) => <Pressable accessibilityRole="button" disabled={lagrer} onPress={() => void velg(a.id)}
        style={[s.rad, { backgroundColor: u.rad, borderRadius: 6, padding: 8 }]}>
        <View style={{ width: 44, height: 44, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {a.coverAssetId ? <AssetImage id={a.coverAssetId} style={StyleSheet.absoluteFill} /> : <Icon name="album" color={u.dempet} size={22} />}
        </View>
        <View style={{ flex: 1 }}><T color={u.tekst} weight="semibold" numberOfLines={1}>{a.name}</T><T color={u.dempet} size={12}>{plural(a.count, 'bilde', 'bilder')}</T></View>
      </Pressable>} />
    <Pressable accessibilityRole="button" style={[s.knapp, { alignSelf: 'flex-end' }]} onPress={lukk}><T color={u.lys}>Avbryt</T></Pressable>
  </View>;
}
const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  knapp: { backgroundColor: u.tonet, minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', alignSelf: 'flex-start', borderRadius: 24 },
});
