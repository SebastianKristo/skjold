import { memo, useLayoutEffect } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useReduceMotion } from '../motion';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { andel, toneløft } from '../ordtid';
import { useFarger } from '../tema';
import type { Lyrics } from '../types';
import { T } from './ui';

type Linje = Lyrics['lines'][number];


type Ord = NonNullable<Linje['words']>[number];
type Skrift = { størrelse: number; stil: { lineHeight: number; letterSpacing: number } };

// To forskjøvne klipp gir en myk kant. Motbevegelsen holder bokstavene
// på plass uten å endre tekstbredde eller beregne linjebrudd per bilde.
function Fyll({ tekst, andelFylt, bredde, forkant, størrelse, stil, farge }: Skrift & {
  tekst: string; andelFylt: SharedValue<number>; bredde: SharedValue<number>; forkant: boolean; farge: string;
}) {
  const x = useDerivedValue(() => {
    const kant = Math.min(5, bredde.value * 0.12);
    const start = forkant ? -bredde.value : -bredde.value - kant;
    return Math.min(0, Math.max(-bredde.value, start + andelFylt.value * (bredde.value + kant)));
  });
  const klipp = useAnimatedStyle(() => ({
    opacity: bredde.value === 0 ? 0 : forkant ? 0.45 : 1,
    transform: [{ translateX: x.value }],
  }));
  const innhold = useAnimatedStyle(() => ({ transform: [{ translateX: -x.value }] }));
  return (
    <Animated.View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, klipp]}>
      <Animated.View style={innhold}>
        <T weight="extrabold" size={størrelse} style={stil} color={farge}>{tekst}</T>
      </Animated.View>
    </Animated.View>
  );
}

function SungetOrd({ ord, tid, størrelse, stil }: Skrift & { ord: Ord; tid: SharedValue<number> }) {
  const colors = useFarger();
  const bredde = useSharedValue(0);
  const fylt = useDerivedValue(() => andel(ord, tid.value));
  const løft = useAnimatedStyle(() => {
    const styrke = toneløft(ord.endMs - ord.startMs, fylt.value);
    return { transform: [{ translateY: -størrelse * 0.075 * styrke }, { scale: 1 + 0.035 * styrke }] };
  });
  const lag = { størrelse, stil, bredde, tekst: ord.text, andelFylt: fylt, farge: colors.text };
  return (
    <Animated.View style={[{ maxWidth: '100%' }, løft]} onLayout={e => { bredde.value = e.nativeEvent.layout.width; }}>
      <T weight="extrabold" size={størrelse} style={stil} color={`rgba(${colors.blekk},0.45)`}>{ord.text}</T>
      <Fyll {...lag} forkant />
      <Fyll {...lag} forkant={false} />
    </Animated.View>
  );
}

export const Ordlinje = memo(function Ordlinje({ ord, pos, spiller, størrelse, høyde, kort, dempet = 0.28 }: {
  ord: NonNullable<Linje['words']>; pos: number | null; dempet?: number; spiller: boolean; størrelse: number; høyde: number; kort?: boolean;
}) {
  const colors = useFarger();
  const rolig = useReduceMotion();
  const tid = useSharedValue(pos ?? 0);
  useLayoutEffect(() => {
    if (pos === null || rolig) return;
    // Følg spillerens målinger. Stopp ved manglende data, pause eller bufring.
    tid.value = pos;
    if (spiller) tid.value = withTiming(pos + 600, { duration: 600, easing: Easing.linear });
    return () => cancelAnimation(tid);
  }, [pos, spiller, rolig, tid]);
  const stil = { lineHeight: høyde, letterSpacing: kort ? 0 : -0.8 };
  return (
    <View accessible accessibilityLabel={ord.map(o => o.text).join('')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: kort ? 2 : 10 }}>
      {ord.map((o, i) => pos !== null && !rolig ? (
        <SungetOrd key={i} ord={o} tid={tid} størrelse={størrelse} stil={stil} />
      ) : (
        <View key={i} style={{ maxWidth: '100%' }}>
          <T weight="extrabold" size={størrelse} style={stil}
            color={pos !== null && pos >= o.startMs ? colors.text : `rgba(${colors.blekk},${dempet})`}>{o.text}</T>
        </View>
      ))}
    </View>
  );
});

export function Tekstkilde({ lyrics, kort }: { lyrics?: Lyrics | null; kort?: boolean }) {
  const colors = useFarger();
  const u = lyrics?.unison;
  if (lyrics?.provider === 'egen' || lyrics?.provider === 'kilde') return <T size={13} color={colors.textDim}>{lyrics.provider === 'egen' ? 'Egen LRC-fil' : 'Tekst fra biblioteket'}</T>;
  if (!u && lyrics?.provider !== 'lrclib' && lyrics?.provider !== 'lyricsplus') return null;
  const base = 'https://unison.betterlyrics.org/';
  return (
    <T size={kort ? 11 : 13} color={`rgba(${colors.blekk},${u ? 0.78 : 0.45})`} style={{ marginTop: kort ? 12 : 18 }}>
      {u ? <>
        <Text accessibilityRole="link" onPress={() => void Linking.openURL(base + 'song/' + encodeURIComponent(u.videoId))}>Tekst fra Unison</Text>
        {' · '}
        <Text accessibilityRole="link" onPress={() => void Linking.openURL(base + 'curator/' + encodeURIComponent(u.keyId))}>{u.displayName}</Text>
      </> : lyrics?.provider === 'lyricsplus' ? 'Tekst fra LyricsPlus' : 'Tekst fra LRCLIB'}
      {lyrics?.gjettet ? ' · Ordtidene er anslått' : ''}
    </T>
  );
}
