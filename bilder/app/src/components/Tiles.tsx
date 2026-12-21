import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { count } from '../format';
import { colors } from '../theme';
import type { Person } from '../types';
import { LinearGradientFallback } from './Gradient';
import { SkjoldMark } from './Brand';
import { Icon } from './Icon';
import { FaceAvatar } from './SkjoldRing';
import { AssetImage } from './Thumb';
import { T } from './ui';

/** Rundt ansikt med navn under (Søk og Personer). */
export function PersonCircle({ person, size = 76, onPress, selected, enkel }: { enkel?: boolean; person: Person; size?: number; onPress?: () => void; selected?: boolean }) {
  return (
    <Pressable onPress={onPress} style={(st) => [{ width: size + 8, alignItems: 'center', gap: 6 }, st.pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={person.name || 'Person uten navn'}>
      <View style={{ width: size, height: size }}>
        <FaceAvatar personId={person.id} size={size} skjoldCover={person.useAvatar} />
        {/* Koblet til en Skjold-konto: et lite Skjold-merke nederst til venstre. */}
        {person.skjold ? (
          <View style={[s.skjoldBadge, { height: Math.max(18, Math.round(size / 4.6)), paddingHorizontal: Math.max(4, Math.round(size / 18)) }]} accessibilityLabel={person.isMe ? 'Deg' : 'Koblet til Skjold-bruker'}>
            <SkjoldMark size={Math.max(8, Math.round(size / 10))} />
          </View>
        ) : null}
        {selected ? <View style={[StyleSheet.absoluteFill, s.faceSel, { borderRadius: size / 2 }]} pointerEvents="none" /> : null}
        {selected ? <View style={s.selBadge}><Icon name="check" size={14} color={colors.bgDeep} strokeWidth={2.6} /></View> : null}
      </View>
      {enkel ? <T size={14} weight="semibold" numberOfLines={1} color={person.name ? colors.text : colors.dim} style={{ maxWidth: size, textAlign: 'center', marginTop: 3 }}>{person.name || 'Legg til navn'}</T> : <>
      <T size={12.5} weight="medium" numberOfLines={1} color={person.name ? colors.text : colors.dim} style={{ textAlign: 'center' }}>{person.isMe ? `${person.name || 'Deg'} (deg)` : person.name || 'Gi navn'}</T>
      <T size={10.5} mono color={colors.faint} style={{ marginTop: -4 }}>{count(person.count)}</T></>}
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
  faceSel: { backgroundColor: 'rgba(224,112,90,0.28)' },
  skjoldBadge: { position: 'absolute', left: 2, bottom: 2, borderRadius: 999, backgroundColor: colors.bgDeep, borderWidth: 1.5, borderColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  selBadge: { position: 'absolute', right: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tile: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  noCover: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tileText: { position: 'absolute', left: 12, right: 12, bottom: 10, gap: 2 },
});
