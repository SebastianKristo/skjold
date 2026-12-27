import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { api } from '../api';
import { colors } from '../theme';
import { T } from './ui';

export function KartMiniatyr({ id, antall, valgt, klar }: {
  id: string; antall: number; valgt: boolean; klar?: () => void;
}) {
  return <View style={s.ramme}>
    <Image source={api.source(api.fileUrl(id, 'thumb'))} onLoadEnd={klar}
      style={[s.bilde, valgt && { borderColor: colors.accentLight, borderWidth: 3 }]} />
    {antall > 1 && <View style={s.antall}>
      <T weight="semibold" size={12} color={colors.bgDeep}>{antall}</T>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  ramme: { width: 70, height: 70, alignItems: 'center', justifyContent: 'center' },
  bilde: { width: 54, height: 54, borderRadius: 15, borderWidth: 2, borderColor: colors.text, backgroundColor: colors.card2 },
  antall: { position: 'absolute', top: 0, right: 0, minWidth: 23, height: 23, paddingHorizontal: 5,
    alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.text },
});
