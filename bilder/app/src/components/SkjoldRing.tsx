import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { api } from '../api';
import { colors } from '../theme';
import { T } from './ui';

/**
 * Skjold-ringen rundt alle profilbilder: fem buer med klokka fra toppen, i fargene fra vifta i merket.
 * Hver bue har 72° plass, med 7° åpning, og den første er sentrert øverst.
 * Ytterst ringen, så en stripe luft i bakgrunnsfargen, så bildet i midten.
 * Én komponent for web, iOS og Android (react-native-svg).
 */
export const RING_COLORS = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'] as const;
const SLOT = 72;
const GAP = 7;

/** Målene for en ring på px piksler. */
export function ringMetrics(px: number) {
  const thick = Math.max(2, Math.round(px / 18));
  const air = Math.max(1.5, Math.round(px / 28));
  const inner = px - 2 * (thick + air);
  return { thick, air, inner };
}

/** Buene som strokeDasharray: lengden på buen og resten av sirkelen, og hvor mye den skal roteres. */
export function ringArcs(px: number) {
  const { thick } = ringMetrics(px);
  const r = (px - thick) / 2;
  const circ = 2 * Math.PI * r;
  const arc = ((SLOT - GAP) / 360) * circ;
  return RING_COLORS.map((color, i) => ({
    color,
    // SVG starter sirkelen klokka tre (0°). Toppen er −90°. Buen starter en halv bue før midten.
    rotate: -90 - (SLOT - GAP) / 2 + i * SLOT,
    dash: `${arc} ${circ - arc}`,
    r,
  }));
}

export function SkjoldRing({ size, children, background = colors.bg, style }: { size: number; children?: ReactNode; background?: string; style?: StyleProp<ViewStyle> }) {
  const { thick, inner } = ringMetrics(size);
  const c = size / 2;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        {/* Luften mellom ringen og bildet, i bakgrunnsfargen. */}
        <Circle cx={c} cy={c} r={size / 2 - thick} fill={background} />
        {ringArcs(size).map((a) => (
          <Circle
            key={a.color}
            cx={c}
            cy={c}
            r={a.r}
            fill="none"
            stroke={a.color}
            strokeWidth={thick}
            strokeDasharray={a.dash}
            strokeLinecap="butt"
            transform={`rotate(${a.rotate} ${c} ${c})`}
          />
        ))}
      </Svg>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
    </View>
  );
}

/** En brukers profilbilde med ring. Uten bilde vises forbokstaven. */
export function UserAvatar({ size, name, email, uri, background }: { size: number; name?: string | null; email?: string | null; uri?: string | null; background?: string }) {
  const { inner } = ringMetrics(size);
  const letter = (name || email || '?').trim().slice(0, 1).toUpperCase();
  return (
    <SkjoldRing size={size} background={background}>
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ width: '100%', height: '100%', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T size={Math.max(10, Math.round(inner * 0.44))} weight="semibold" color={colors.bgDeep}>{letter}</T>
        </View>
      )}
    </SkjoldRing>
  );
}

/** Den innloggede brukeren. */
export function MeAvatar({ size, background }: { size: number; background?: string }) {
  const u = api.user;
  return <UserAvatar size={size} name={u?.name} email={u?.email} uri={u?.avatarUrl} background={background} />;
}

/** Ansiktet til en person med ring. */
export function FaceAvatar({ personId, size, background }: { personId: string; size: number; background?: string }) {
  return (
    <SkjoldRing size={size} background={background}>
      <Image source={api.source(api.personThumbUrl(personId))} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={120} />
    </SkjoldRing>
  );
}
