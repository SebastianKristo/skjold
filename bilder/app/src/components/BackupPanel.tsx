import { useCallback, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useBackupStatus } from '../backup/engine';
import { beholdAapen, panelAndel } from '../backup/drag';
import { statusTekst } from '../backup/nett';
import { count } from '../format';
import { useFarger } from '../Palett';
import { colors } from '../theme';
import { androidOppsett } from './layout';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

export const PANEL = 132;
export const harPanel = Platform.OS !== 'web' || androidOppsett;

export function useBackupPanel(velger: boolean) {
  const [aapen, settAapen] = useState(false);
  const andel = useSharedValue(0);
  const start = useSharedValue({ y: 0, fra: 0 });
  const rull = useSharedValue(0);
  const liste = useMemo(() => Gesture.Native(), []);
  const bytt = useCallback((vis: boolean) => {
    'worklet';
    andel.value = withTiming(vis ? 1 : 0, { duration: vis ? 305 : 215 });
    runOnJS(settAapen)(vis);
  }, [andel]);
  const gest = useMemo(() => {
    const pan = Gesture.Pan().enabled(harPanel && !velger).maxPointers(1)
      .activeOffsetY(aapen ? [-7, 7] : 7).failOffsetX([-10, 10]);
    if (!aapen) pan.failOffsetY(-7);
    if (Platform.OS !== 'web') pan.blocksExternalGesture(liste);
    return pan
      .onBegin(e => {
        'worklet';
        start.value = { y: e.absoluteY, fra: andel.value };
      })
      .onTouchesDown((e, m) => {
        'worklet';
        if (rull.value > 1 || e.numberOfTouches !== 1) return m.fail();
      })
      .onStart(() => { 'worklet'; cancelAnimation(andel); })
      .onUpdate(e => {
        'worklet';
        andel.value = panelAndel(start.value.fra, e.absoluteY - start.value.y, PANEL);
      })
      .onEnd((e, ok) => {
        'worklet';
        bytt(ok ? beholdAapen(andel.value, e.velocityY) : start.value.fra >= 0.5);
      });
  }, [velger, liste, rull, start, andel, bytt, aapen]);
  return useMemo(() => ({ aapen, andel, gest, liste, rull, bytt }), [aapen, andel, gest, liste, rull, bytt]);
}

export function BackupPanel({ andel, aapen, marg }: { andel: SharedValue<number>; aapen: boolean; marg: number }) {
  const b = useBackupStatus();
  const f = useFarger();
  const stil = useAnimatedStyle(() => ({ height: PANEL * andel.value }));
  const kort = useAnimatedStyle(() => ({ opacity: Math.max(0, (andel.value - 0.55) / 0.45), transform: [{ translateY: (andel.value - 1) * 32 }] }));
  const merke = useAnimatedStyle(() => ({
    opacity: 4 * andel.value * (1 - andel.value),
    transform: [{ rotate: (andel.value * 180) + 'deg' }, { scale: 0.5 + andel.value }],
  }));
  const tekst = !b.enabled ? 'Sett opp automatisk backup' : b.state === 'error' ? b.message || 'Se detaljer'
    : b.total ? count(b.backedUp) + ' av ' + count(b.total) + ' bilder og videoer tatt vare på' : 'Velg album og se innstillinger';
  return (
    <Animated.View style={[{ overflow: 'hidden', paddingHorizontal: marg }, stil]} pointerEvents={aapen ? 'auto' : 'none'}
      accessibilityElementsHidden={!aapen} importantForAccessibility={aapen ? 'auto' : 'no-hide-descendants'}>
      <Animated.View style={[s.merke, merke, { backgroundColor: f.accent }]} />
      <Animated.View style={[{ gap: 10 }, kort]}>
        <T size={20} weight="semibold" numberOfLines={1} adjustsFontSizeToFit>{statusTekst(b)}</T>
        <Pressable style={s.rad} accessibilityRole="button" accessibilityLabel={tekst + '. Åpne backupinnstillinger'} onPress={() => router.navigate('/backup' as never)}>
          <Icon name={b.enabled && b.total && !b.remaining ? 'check' : 'backup'} size={22} color={f.accent} />
          <T size={14} numberOfLines={2} style={{ flex: 1 }}>{tekst}</T>
          <Icon name="chevronRight" size={18} color={f.silver} />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  merke: { position: 'absolute', top: 16, alignSelf: 'center', height: 32, width: 32, borderRadius: 11 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 21, height: 68, paddingHorizontal: 16, backgroundColor: colors.bg },
});
