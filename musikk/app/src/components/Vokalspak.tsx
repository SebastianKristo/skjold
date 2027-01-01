import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, View, type GestureResponderEvent } from 'react-native';
import { DUR, KURVE, useReduceMotion } from '../motion';
import { BlurView } from 'expo-blur';
import Svg, { Path } from 'react-native-svg';
import { spakFot, spakHøyde, spakNivå, vokalFraY } from '../karaoke';
import { useFarger } from '../tema';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

function Sangmikrofon({ farge, stjerner }: { farge: string; stjerner: boolean }) {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill={farge}>
      <Path d="M14.4 3.5a4 4 0 0 1 5.7 5.6zM13.4 4.6l5.6 5.6a4 4 0 0 1-5.6-5.6Z" />
      <Path d="M12 9 3.8 18.6l1.6 1.6L15 12M4.5 19.5 3 21" fill="none" stroke={farge} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      {stjerner && <Path d="M6 2 7 5 10 6 7 7 6 10 5 7 2 6 5 5ZM18 13l1.2 3.8L23 18l-3.8 1.2L18 23l-1.2-3.8L13 18l3.8-1.2Z" />}
    </Svg>
  );
}

export function Vokalspak({ nivå, venter, endre }: {
  nivå: number; venter: boolean; endre: (verdi: number) => void;
}) {
  const f = useFarger();
  const rolig = useReduceMotion();
  const [åpen, åpne] = useState(false);
  const [drag, settDrag] = useState<number | null>(null);
  const [plass, settPlass] = useState(0);
  const [fokus, settFokus] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;
  const høyde = Math.min(138, Math.max(44, plass - 80));
  const vis = drag ?? nivå;
  const aktiv = nivå < 100;
  useEffect(() => {
    if (rolig) { anim.setValue(åpen ? 1 : 0); return; }
    const a = Animated.timing(anim, { toValue: åpen ? 1 : 0, duration: åpen ? DUR.middels : DUR.toning,
      easing: åpen ? KURVE.inn : KURVE.ut, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [anim, åpen, rolig]);
  useEffect(() => {
    if (!åpen || venter || drag !== null || fokus) return;
    const tid = setTimeout(() => åpne(false), 4000);
    return () => clearTimeout(tid);
  }, [åpen, venter, drag, fokus, nivå]);
  const les = (e: GestureResponderEvent) => vokalFraY(e.nativeEvent.locationY, høyde);
  const juster = (opp: boolean) => endre(Math.max(0, Math.min(100, nivå + (opp ? 5 : -5))) / 100);
  const trykk = () => {
    settFokus(false);
    if (venter) { endre(1); åpne(false); return; }
    if (åpen) { if (aktiv) endre(1); åpne(false); return; }
    åpne(true);
    if (!aktiv) endre(0);
  };
  const etikett = venter ? 'Avbryt karaoke' : åpen ? (aktiv ? 'Spill originalen' : 'Lukk vokalnivå') :
    aktiv ? 'Juster vokalnivå' : 'Demp vokalen';
  const start = useRef({ y: 0, fot: false, flyttet: false });
  if (Platform.OS === 'ios') {
    const lys = åpen || aktiv;
    const blekk = lys ? '#292932' : f.text;
    const lesNivå = (e: GestureResponderEvent) => spakNivå(e.nativeEvent.locationY);
    return (
      <Animated.View style={{ width: 44, borderRadius: 22, overflow: 'hidden', marginHorizontal: 4,
        height: anim.interpolate({ inputRange: [0, 1], outputRange: [44, spakHøyde] }) }}>
        <BlurView pointerEvents="none" tint={f.lys ? 'light' : 'dark'} intensity={45}
          style={{ position: 'absolute', inset: 0 }} />
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0,
          backgroundColor: f.lys ? '#1C23364D' : '#FFFFFF42' }} />
        <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 0, width: '100%',
          backgroundColor: '#FFFFFFDF', height: anim.interpolate({ inputRange: [0, 1],
            outputRange: [aktiv ? 44 : 0, spakFot + (spakHøyde - spakFot) * vis / 100] }) }} />
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: '100%', alignItems: 'center',
          bottom: anim.interpolate({ inputRange: [0, 1], outputRange: [10.5, 7] }) }}>
          {venter ? <ActivityIndicator color={blekk} /> : <Sangmikrofon farge={blekk} stjerner={!åpen} />}
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: 22,
          borderWidth: 0.5, borderColor: f.lys ? '#191A252F' : '#FFFFFF36' }} />
        {!åpen ? (
          <Pressable accessibilityRole="button" accessibilityLabel={etikett} accessibilityState={{ selected: aktiv, expanded: false }}
            style={{ flex: 1 }} onPress={trykk} />
        ) : (
          <View accessible accessibilityRole="adjustable" accessibilityLabel="Vokalnivå"
            accessibilityValue={{ min: 0, max: 100, now: vis, text: `${vis} %` }}
            accessibilityState={{ busy: venter, expanded: true }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate', label: etikett }]}
            onAccessibilityAction={e => {
              const navn = e.nativeEvent.actionName;
              if (navn === 'activate') trykk();
              else juster(navn === 'increment');
            }}
            style={{ flex: 1 }} onStartShouldSetResponder={() => true}
            onResponderGrant={e => {
              const y = e.nativeEvent.locationY;
              const fot = y >= spakHøyde - spakFot;
              start.current = { y, fot, flyttet: false };
              settDrag(fot ? nivå : spakNivå(y));
            }}
            onResponderMove={e => {
              if (Math.abs(e.nativeEvent.locationY - start.current.y) > 4) start.current.flyttet = true;
              if (start.current.flyttet) settDrag(lesNivå(e));
            }}
            onResponderTerminationRequest={() => false}
            onResponderTerminate={() => settDrag(null)}
            onResponderRelease={e => {
              settDrag(null);
              if (start.current.fot && !start.current.flyttet) trykk();
              else endre(lesNivå(e) / 100);
            }} />
        )}
      </Animated.View>
    );
  }
  return (
    <View pointerEvents="box-none" style={{ height: '100%', width: 52, alignItems: 'center', justifyContent: 'flex-end' }}
      onLayout={e => settPlass(e.nativeEvent.layout.height)}>
      <Animated.View pointerEvents="none" style={{ opacity: anim, marginBottom: 6 }}>
        <T size={13} weight="bold" style={{ fontVariant: ['tabular-nums'] }}>{venter ? '…' : `${vis} %`}</T>
      </Animated.View>
      <Glass radius={23} style={{ width: 46, overflow: 'hidden' }}>
        <Animated.View style={{ height: Animated.multiply(anim, høyde), overflow: 'hidden' }}>
          {åpen && <View accessible accessibilityRole="adjustable" accessibilityLabel="Vokalnivå"
            accessibilityValue={{ min: 0, max: 100, now: vis }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={e => juster(e.nativeEvent.actionName === 'increment')}
            onBlur={() => settFokus(false)}
            {...(Platform.OS === 'web' ? { tabIndex: 0, onKeyDown: e => {
              const key = e.nativeEvent.key;
              if (key === 'ArrowUp' || key === 'ArrowDown') { e.preventDefault(); settFokus(true); juster(key === 'ArrowUp'); }
            } } : {})}
            style={{ height: høyde, justifyContent: 'flex-end', ...(Platform.OS === 'web' ? { touchAction: 'none' as const } : {}) }}
            onStartShouldSetResponder={() => true}
            onResponderGrant={e => { settFokus(false); settDrag(les(e)); }}
            onResponderMove={e => settDrag(les(e))}
            onResponderTerminationRequest={() => false}
            onResponderTerminate={() => settDrag(null)}
            onResponderRelease={e => { settDrag(null); endre(les(e) / 100); }}>
            <View pointerEvents="none" style={{ height: `${vis}%`, backgroundColor: f.text }} />
          </View>}
        </Animated.View>
        <Pressable onPress={trykk} accessibilityRole="button" accessibilityLabel={etikett}
          accessibilityState={{ expanded: åpen, busy: venter, selected: aktiv }}
          style={{ height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: aktiv || åpen ? f.text : 'transparent' }}>
          {venter ? <ActivityIndicator color={f.bgDeep} /> :
            <Icon name="mic" size={22} color={aktiv || åpen ? f.bgDeep : f.text} />}
        </Pressable>
      </Glass>
    </View>
  );
}
