import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { api } from '../api';
import { Icon, type IconName } from './Icon';
import { T } from './ui';

// Fliser på Søk (Apple Music): en mettet farge, et omslag tonet i samme farge
// til høyre, og navnet nederst til venstre.

export const TILE_COLORS = ['#E5334B', '#D9653F', '#C2BB3E', '#D46A8C', '#6587E6', '#55B07A', '#C78A45', '#4FB87C', '#8A74D3', '#3E9BC4', '#B4505E', '#5E9C4E', '#D0843A', '#7B62C4', '#2F9E96', '#C2486F'];

export function tileColor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}

export function BrowseTile({ title, color, coverId, icon, width, height, onPress }: { title: string; color: string; coverId?: string | null; icon?: IconName; width: number; height: number; onPress: () => void }) {
  const img = coverId ? api.coverUrl(coverId, 300) : null;
  const pic = height * 0.95;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ width, height, borderRadius: 14, overflow: 'hidden', backgroundColor: color }, pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel={title}>
      {img ? (
        <View style={[s.pic, { width: pic, height: pic, right: -pic * 0.08, bottom: -pic * 0.1 }]} pointerEvents="none">
          <Image source={{ uri: img }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          {/* Tone bildet i flisens farge, og la det gli over i fargen mot venstre. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.55 }]} />
          <LinearGradient colors={[color, `${color}00`]} start={{ x: 0, y: 0.5 }} end={{ x: 0.55, y: 0.5 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={[`${color}00`, color]} start={{ x: 0.5, y: 0.55 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : icon ? (
        <View style={{ position: 'absolute', right: -height * 0.12, top: -height * 0.06, opacity: 0.28 }} pointerEvents="none">
          <Icon name={icon} size={height * 0.95} color="#FFFFFF" strokeWidth={1.4} />
        </View>
      ) : null}
      <View style={s.label} pointerEvents="none">
        <T weight="extrabold" size={Math.min(22, width / 9)} color="#FFFFFF" numberOfLines={2} style={s.text}>{title}</T>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  pic: { position: 'absolute', transform: [{ rotate: '0deg' }] },
  label: { position: 'absolute', left: 16, right: 16, bottom: 14 },
  text: { letterSpacing: -0.4, lineHeight: 26, textShadowColor: 'rgba(0,0,0,0.18)', textShadowRadius: 6 },
});
