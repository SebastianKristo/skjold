import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { api } from '../api';
import { useBackupStatus } from '../backup/engine';
import { statusTekst } from '../backup/nett';
import { useFarger } from '../Palett';
import { UserAvatar } from './SkjoldRing';
import { Icon } from './Icon';
import { Pressable } from './Trykk';

const Bue = Animated.createAnimatedComponent(Circle);
const blaa = '#91b8fa';
const lengde = Math.PI * 44;

function AktivRing({ andel }: { andel: number }) {
  const vinkel = useSharedValue(0);
  const fylt = useSharedValue(andel);
  useEffect(() => {
    vinkel.value = withRepeat(withTiming(360, { duration: 2600, easing: Easing.linear }), -1);
    return () => cancelAnimation(vinkel);
  }, [vinkel]);
  useEffect(() => { fylt.value = withTiming(andel, { duration: 240 }); }, [andel, fylt]);
  const stil = useAnimatedStyle(() => ({ transform: [{ rotate: vinkel.value + 'deg' }] }));
  const bue = useAnimatedProps(() => ({ strokeDashoffset: lengde * (1 - fylt.value) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, stil]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 48 48">
        <Circle cx={24} cy={24} r={22} fill="none" stroke={blaa} strokeWidth={3} strokeLinecap="round"
          strokeDasharray={[0.1, lengde / 24 - 0.1]} opacity={0.76} />
        <Bue cx={24} cy={24} r={22} fill="none" stroke={blaa} strokeWidth={3} strokeLinecap="round"
          strokeDasharray={[lengde, lengde]} animatedProps={bue} />
      </Svg>
    </Animated.View>
  );
}

export function BackupProfil({ size, onBackup }: { size: number; onBackup?: () => void }) {
  const b = useBackupStatus();
  const f = useFarger();
  const u = api.user;
  const av = !b.enabled || b.state === 'off';
  const aktiv = !av && (b.state === 'running' || b.state === 'checking');
  const feil = !av && b.state === 'error';
  const ferdig = !av && !aktiv && !feil && b.state !== 'waiting' && !b.remaining && (b.total > 0 || b.state === 'done');
  const farge = av ? '#a0a0a3' : aktiv ? blaa : ferdig ? '#86d09c' : feil ? f.danger : f.gold;
  const merke = Math.round(size * 0.41);
  const andel = b.total ? Math.min(1, (b.backedUp + (b.current?.progress ?? 0)) / b.total) : 0.24;
  return (
    <View style={{ width: size, height: size }}>
      <Pressable onPress={() => router.navigate('/innstillinger' as never)} accessibilityRole="button"
        accessibilityLabel="Konto og innstillinger" style={[StyleSheet.absoluteFill, s.senter]}>
        <UserAvatar size={size - (aktiv ? 10 : 5)} name={u?.name} email={u?.email} uri={u?.avatarUrl} />
        {aktiv ? <AktivRing andel={andel} /> : <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.kant, { borderRadius: size / 2 }]} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={statusTekst(b) + '. Åpne backup'}
        onPress={onBackup ?? (() => router.navigate('/backup' as never))}
        hitSlop={4} style={{ position: 'absolute', right: 0, bottom: 0 }}>
        <Animated.View key={farge} entering={FadeIn.duration(160)} style={[s.senter, { width: merke, height: merke,
          borderRadius: merke / 2, borderWidth: 1.6, borderColor: f.bg, backgroundColor: farge }]}>
          {aktiv ? <Svg width={merke * 0.64} height={merke * 0.64} viewBox="0 0 20 20">
            <Path d="M10 17V3M3.5 9.5 10 3l6.5 6.5" fill="none" stroke="#17202c" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          </Svg> : <Icon name={av ? 'cloud' : ferdig ? 'check' : feil ? 'info' : 'pause'} color="#16201c" size={merke * 0.7} strokeWidth={3} />}
        </Animated.View>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  senter: { alignItems: 'center', justifyContent: 'center' },
  kant: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff44' },
});
