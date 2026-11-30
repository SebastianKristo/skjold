import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { api } from '../api';
import { ringArcs, ringMetrics } from '../core/ring';
import { colors } from '../theme';
import { T } from './ui';

/**
 * Skjold-ringen rundt profilbildet: fem buer med klokka fra toppen (#f0c46a, #e0705a, #b04a9a, #7a8cff, #5fb3a1),
 * 72° hver med 7° mellomrom, den første sentrert øverst. Tykkelse max(2, round(px/18)), luft max(1,5, round(px/28)),
 * og bildet inni har padding = tykkelse + luft. Samme som i Skjold Bilder. Målene ligger i core/ring.ts (testet).
 * Vises bare når /api/me gir `ring: true` (en Skjold-økt), eller for andre brukere med Skjold-konto i lister.
 */
export function SkjoldRing({ size, children, background = colors.bg, style }: { size: number; children?: ReactNode; background?: string; style?: StyleProp<ViewStyle> }) {
  const { thick, inner } = ringMetrics(size);
  const c = size / 2;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        <Circle cx={c} cy={c} r={size / 2 - thick} fill={background} />
        {ringArcs(size).map((a) => (
          <Circle key={a.color} cx={c} cy={c} r={a.r} fill="none" stroke={a.color} strokeWidth={thick} strokeDasharray={a.dash} strokeLinecap="butt" transform={`rotate(${a.rotate} ${c} ${c})`} />
        ))}
      </Svg>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
    </View>
  );
}

export function UserAvatar({ size, name, uri, background, ring = false }: { size: number; name?: string | null; uri?: string | null; background?: string; ring?: boolean }) {
  const inner = ring ? ringMetrics(size).inner : size;
  const letter = (name || '?').trim().slice(0, 1).toUpperCase();
  const content = uri ? (
    <Image source={api.source(uri)} style={{ width: '100%', height: '100%' }} contentFit="cover" accessibilityIgnoresInvertColors />
  ) : (
    <View style={{ width: '100%', height: '100%', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <T size={Math.max(10, Math.round(inner * 0.44))} weight="semibold" color={colors.bgDeep}>{letter}</T>
    </View>
  );
  if (ring) return <SkjoldRing size={size} background={background}>{content}</SkjoldRing>;
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.card3 }}>{content}</View>;
}

/** Den innloggede brukeren. Ringen bare når /api/me sier `ring: true`. */
export function MeAvatar({ size, background }: { size: number; background?: string }) {
  const u = api.user;
  const uri = u?.avatar_url ? (u.avatar_url.startsWith('/') ? api.serverUrl + u.avatar_url : u.avatar_url) : null;
  return <UserAvatar size={size} name={u?.name || u?.username} uri={uri} background={background} ring={Boolean(u?.ring)} />;
}
