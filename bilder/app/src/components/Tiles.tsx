import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { api } from '../api';
import { count } from '../format';
import { colors } from '../theme';
import type { Person } from '../types';
import { LinearGradientFallback } from './Gradient';
import { Icon } from './Icon';
import { AssetImage } from './Thumb';
import { T } from './ui';

/** Rundt ansikt med navn under (Utforsk og Personer). */
export function PersonCircle({ person, size = 76, onPress, selected }: { person: Person; size?: number; onPress?: () => void; selected?: boolean }) {
  return (
    <Pressable onPress={onPress} style={(st) => [{ width: size + 8, alignItems: 'center', gap: 6 }, st.pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={person.name || 'Person uten navn'}>
      <View style={[s.face, { width: size, height: size, borderRadius: size / 2 }, selected && s.faceSel]}>
        <Image source={api.source(api.personThumbUrl(person.id))} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={120} />
        {selected ? <View style={s.selBadge}><Icon name="check" size={14} color={colors.bgDeep} strokeWidth={2.6} /></View> : null}
      </View>
      <T size={12.5} weight="medium" numberOfLines={1} color={person.name ? colors.text : colors.dim} style={{ textAlign: 'center' }}>{person.name || 'Gi navn'}</T>
      <T size={10.5} mono color={colors.faint} style={{ marginTop: -4 }}>{count(person.count)}</T>
    </Pressable>
  );
}

/** Kort med bilde og tekst nederst (steder, ting, album). */
export function CoverTile({ cover, title, subtitle, onPress, width, height, icon }: { cover?: string | null; title: string; subtitle?: string; onPress?: () => void; width: number; height?: number; icon?: 'album' | 'pin' | 'tag' }) {
  return (
    <Pressable onPress={onPress} style={(st) => [{ width }, st.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={title}>
      <View style={[s.tile, { width, height: height ?? width }]}>
        {cover ? <AssetImage id={cover} /> : <View style={s.noCover}><Icon name={icon ?? 'image'} size={28} color={colors.faint} /></View>}
        <LinearGradientFallback style={StyleSheet.absoluteFill} />
        <View style={s.tileText}>
          <T size={14} weight="semibold" numberOfLines={1} color="#fff">{title}</T>
          {subtitle ? <T size={11} mono numberOfLines={1} color="rgba(242,242,238,0.75)">{subtitle}</T> : null}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  face: { overflow: 'hidden', backgroundColor: colors.card3, borderWidth: 1, borderColor: colors.line },
  faceSel: { borderWidth: 3, borderColor: colors.accent },
  selBadge: { position: 'absolute', right: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tile: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  noCover: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tileText: { position: 'absolute', left: 12, right: 12, bottom: 10, gap: 2 },
});
