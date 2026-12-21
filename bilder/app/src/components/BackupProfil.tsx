import { ProfilKnapp } from './ProfilMeny';
import { useEffect, useState } from 'react';
import { useOpplasting } from '../backup/webOpplasting';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { FadeIn, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { api } from '../api';
import { useBackupStatus } from '../backup/engine';
import { statusTekst } from '../backup/nett';
import { useFarger } from '../Palett';
import { MeAvatar, UserAvatar } from './SkjoldRing';
import { Icon } from './Icon';
import { Pressable } from './Trykk';

const Bue = Animated.createAnimatedComponent(Circle);
const blaa = '#91b8fa';
const lengde = Math.PI * 44;

function AktivRing({ andel }: { andel: number }) {
  const fylt = useSharedValue(0);
  useEffect(() => { fylt.value = withTiming(andel, { duration: 180 }); }, [andel, fylt]);
  const bue = useAnimatedProps(() => ({ strokeDashoffset: lengde * (1 - fylt.value) }));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 48 48">
        <Circle cx={24} cy={24} r={22} fill="none" stroke={blaa} strokeWidth={3} strokeLinecap="round"
          strokeDasharray={[0.1, lengde / 24 - 0.1]} opacity={0.76} />
        <Bue transform="rotate(-90 24 24)" cx={24} cy={24} r={22} fill="none" stroke={blaa} strokeWidth={3} strokeLinecap="round"
          strokeDasharray={[lengde, lengde]} animatedProps={bue} />
      </Svg>
    </View>
  );
}

export function WebProfil({ size }: { size: number }) {
  const jobb = useOpplasting();
  if (!jobb) return <MeAvatar size={size} />;
  const merke = Math.round(size * 0.41);
  const farge = jobb.error ? '#ff9588' : jobb.ferdig ? '#86d09c' : blaa;
  return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    accessibilityRole="progressbar" accessibilityLabel={jobb.error || 'Opplasting'} accessibilityValue={{ now: jobb.done, min: 0, max: jobb.total }}>
    <UserAvatar size={size - 10} name={api.user?.name} email={api.user?.email} uri={api.user?.avatarUrl} />
    <AktivRing andel={jobb.done / Math.max(1, jobb.total)} />
    <View style={[s.senter, { position: 'absolute', bottom: 0, right: 0, width: merke, height: merke, borderRadius: merke, backgroundColor: farge }]}>
      <Icon name={jobb.error ? 'info' : jobb.ferdig ? 'check' : 'upload'} size={merke * 0.72} color="#17202c" />
    </View>
  </View>;
}

export function BackupProfil({ size, onBackup }: { size: number; onBackup?: () => void }) {
  return Platform.OS === 'web' ? <ProfilKnapp><WebProfil size={size} /></ProfilKnapp> : <MobilProfil size={size} onBackup={onBackup} />;
}

function MobilProfil({ size, onBackup }: { size: number; onBackup?: () => void }) {
  const b = useBackupStatus();
  const f = useFarger();
  const u = api.user;
  const av = !b.enabled || b.state === 'off';
  const aktiv = !av && (b.state === 'running' || b.state === 'checking');
  const feil = !av && b.state === 'error';
  const ferdig = !av && !aktiv && !feil && b.state !== 'waiting' && !b.remaining && (b.total > 0 || b.state === 'done');
  // La den siste buen nå klokken tolv før vi bytter til ferdigmerket.
  const [avrunder, settAvrunder] = useState(false);
  useEffect(() => {
    if (aktiv) { settAvrunder(true); return; }
    if (!ferdig) { settAvrunder(false); return; }
    const slutt = setTimeout(() => settAvrunder(false), 210);
    return () => clearTimeout(slutt);
  }, [aktiv, ferdig]);
  const visBue = aktiv || (ferdig && avrunder);
  const visSkjoldRing = ferdig && !visBue && Boolean(u?.ring);
  const farge = av ? '#a0a0a3' : visBue ? blaa : ferdig ? '#86d09c' : feil ? f.danger : f.gold;
  const merke = Math.round(size * 0.41);
  const andel = ferdig ? 1 : b.ringProgress ?? 0;
  return (
    <View style={{ width: size, height: size }}>
      <ProfilKnapp style={[StyleSheet.absoluteFill, s.senter]}>
        <UserAvatar ring={visSkjoldRing} background={f.bg} size={visSkjoldRing ? size : size - (visBue ? 10 : 5)} name={u?.name} email={u?.email} uri={u?.avatarUrl} />
        {visBue ? <AktivRing andel={andel} /> : visSkjoldRing ? null : <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.kant, { borderRadius: size / 2 }]} />}
      </ProfilKnapp>
      <Pressable accessibilityRole="button" accessibilityLabel={statusTekst(b) + '. Åpne backup'}
        onPress={onBackup ?? (() => router.navigate('/backup' as never))}
        hitSlop={4} style={{ position: 'absolute', right: 0, bottom: 0 }}>
        <Animated.View key={farge} entering={FadeIn.duration(160)} style={[s.senter, { width: merke, height: merke,
          borderRadius: merke / 2, borderWidth: 1.6, borderColor: f.bg, backgroundColor: farge }]}>
          {visBue ? <Svg width={merke * 0.64} height={merke * 0.64} viewBox="0 0 20 20">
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
